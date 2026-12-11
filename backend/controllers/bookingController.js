const Booking = require('../models/Booking');
const Item = require('../models/Item');
const Review = require('../models/Review');
const { createAndEmitNotification } = require('../utils/notify');
const { withLock } = require('../utils/lock');
const { HttpError, isValidId, sendControllerError } = require('../utils/http');
const {
  MS_PER_DAY,
  normalizeUtcDate,
  getTodayUtc,
  calcBookingAmounts,
  generateOtpPair,
  extractId,
  scopeBookingForUser
} = require('../utils/bookingHelpers');

const BLOCKING_STATUSES = ['APPROVED', 'LIVE'];
const MAX_RENTAL_DAYS = 90;
const MAX_ADVANCE_DAYS = 365;
const MAX_OTP_ATTEMPTS = 5;
const OTP_LOCK_MINUTES = 10;

const bookingPopulate = [
  { path: 'item', select: 'title images dailyRate securityDeposit city category isActive' },
  { path: 'renter', select: 'name email phone city isVerified ratingSum ratingCount' },
  { path: 'owner', select: 'name email phone city isVerified ratingSum ratingCount' }
];

const emitUpdate = (req, booking) => {
  const emitter = req.app.get('emitBookingUpdate');
  if (emitter) {
    emitter(booking);
  }
};

const timelineEntry = (title, description = '') => ({ title, description, timestamp: new Date() });

const pushTimeline = (booking, title, description) => {
  booking.timeline.push(timelineEntry(title, description));
};

const dayLabel = (days) => `${days} ${days === 1 ? 'day' : 'days'}`;

const cleanReason = (reason) =>
  typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 200) : '';

const overlapQuery = (itemId, start, end, statuses, excludeId) => {
  const query = {
    item: itemId,
    status: { $in: statuses },
    startDate: { $lte: end },
    endDate: { $gte: start }
  };
  if (excludeId) query._id = { $ne: excludeId };
  return query;
};

const loadPopulated = (id) => Booking.findById(id).populate(bookingPopulate);

// Loads a booking and makes sure the caller is one of its two participants.
const loadParticipantBooking = async (req) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw new HttpError(404, 'Booking not found');
  const uid = req.user._id.toString();
  const isRenter = booking.renter.toString() === uid;
  const isOwner = booking.owner.toString() === uid;
  if (!isRenter && !isOwner) throw new HttpError(403, 'Not authorized to access this booking');
  return { booking, isRenter, isOwner };
};

// Applies an update only if the booking is still in the expected state, so a
// double click or two tabs can never apply the same transition twice.
const transition = async (bookingId, expected, update) => {
  const updated = await Booking.findOneAndUpdate({ _id: bookingId, ...expected }, update, {
    new: true
  });
  if (!updated) {
    throw new HttpError(409, 'This booking was just updated. Refresh to see its latest status.');
  }
  return updated;
};

const assertOtpNotLocked = (booking) => {
  if (booking.otpLockedUntil && booking.otpLockedUntil.getTime() > Date.now()) {
    const minutes = Math.ceil((booking.otpLockedUntil.getTime() - Date.now()) / 60000);
    throw new HttpError(
      429,
      `Too many incorrect OTP attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`
    );
  }
};

const registerFailedOtp = async (booking, label) => {
  const attempts = (booking.otpFailedAttempts || 0) + 1;
  const update = { otpFailedAttempts: attempts };
  if (attempts >= MAX_OTP_ATTEMPTS) {
    update.otpFailedAttempts = 0;
    update.otpLockedUntil = new Date(Date.now() + OTP_LOCK_MINUTES * 60000);
  }
  await Booking.updateOne({ _id: booking._id }, { $set: update });
  const remaining = MAX_OTP_ATTEMPTS - attempts;
  if (remaining <= 0) {
    throw new HttpError(
      429,
      `Too many incorrect OTP attempts. Verification is locked for ${OTP_LOCK_MINUTES} minutes.`
    );
  }
  throw new HttpError(
    400,
    `Invalid ${label} OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`
  );
};

const respond = (res, req, booking, status = 200) =>
  res.status(status).json({ booking: scopeBookingForUser(booking, req.user._id) });

const getBookedDates = async (req, res) => {
  try {
    const bookings = await Booking.find({
      item: req.params.itemId,
      status: { $in: BLOCKING_STATUSES },
      endDate: { $gte: getTodayUtc() }
    })
      .select('startDate endDate')
      .sort({ startDate: 1 })
      .lean();
    return res.status(200).json({ bookedRanges: bookings });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const createBooking = async (req, res) => {
  try {
    const { itemId, startDate, endDate } = req.body;
    if (!itemId || !startDate || !endDate) {
      return res.status(400).json({ message: 'itemId, startDate, and endDate are required' });
    }
    if (!isValidId(itemId)) {
      return res.status(400).json({ message: 'Invalid itemId' });
    }

    const item = await Item.findById(itemId);
    if (!item || !item.isActive) {
      return res.status(404).json({ message: 'Item not found or currently unavailable' });
    }
    if (item.owner.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot rent your own item' });
    }

    const start = normalizeUtcDate(startDate);
    const end = normalizeUtcDate(endDate);
    if (!start || !end) {
      return res.status(400).json({ message: 'Invalid date format' });
    }
    if (end < start) {
      return res.status(400).json({ message: 'End date must be on or after start date' });
    }
    const today = getTodayUtc();
    if (start < today) {
      return res.status(400).json({ message: 'Start date cannot be in the past' });
    }
    if ((start - today) / MS_PER_DAY > MAX_ADVANCE_DAYS) {
      return res.status(400).json({ message: 'Bookings can be made at most one year in advance' });
    }

    const amounts = calcBookingAmounts(start, end, item.dailyRate, item.securityDeposit);
    if (amounts.days > MAX_RENTAL_DAYS) {
      return res
        .status(400)
        .json({ message: `A single rental can be at most ${MAX_RENTAL_DAYS} days long` });
    }

    const booking = await withLock(`item:${item._id}`, async () => {
      const overlap = await Booking.exists(overlapQuery(item._id, start, end, BLOCKING_STATUSES));
      if (overlap) {
        throw new HttpError(409, 'Selected dates overlap an existing booking');
      }
      const duplicate = await Booking.exists({
        ...overlapQuery(item._id, start, end, ['PENDING']),
        renter: req.user._id
      });
      if (duplicate) {
        throw new HttpError(
          409,
          'You already have a pending request for these dates. Wait for the owner or cancel it first.'
        );
      }

      return Booking.create({
        item: item._id,
        renter: req.user._id,
        owner: item.owner,
        startDate: start,
        endDate: end,
        days: amounts.days,
        dailyRate: amounts.dailyRate,
        baseRent: amounts.baseRent,
        discountAmount: amounts.discountAmount,
        rentAmount: amounts.rentAmount,
        securityDeposit: amounts.securityDeposit,
        totalAmount: amounts.totalAmount,
        status: 'PENDING',
        timeline: [
          timelineEntry(
            'Rental Requested',
            `Booking request submitted for ${dayLabel(amounts.days)}.`
          )
        ]
      });
    });

    const populated = await loadPopulated(booking._id);
    emitUpdate(req, populated);
    await createAndEmitNotification(req, {
      userId: item.owner,
      type: 'BOOKING_REQUEST',
      title: 'New Rental Request',
      message: `${req.user.name} requested ${item.title} (${dayLabel(amounts.days)}).`,
      link: '/incoming-orders',
      bookingId: booking._id
    });
    return respond(res, req, populated, 201);
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const getMyBookings = async (req, res) => {
  try {
    const role = req.query.role;
    const wantRenter = role !== 'owner';
    const wantOwner = role !== 'renter';
    const find = (filter) =>
      Booking.find(filter).populate(bookingPopulate).sort({ createdAt: -1 }).lean();

    const [renterDocs, ownerDocs] = await Promise.all([
      wantRenter ? find({ renter: req.user._id }) : [],
      wantOwner ? find({ owner: req.user._id }) : []
    ]);

    return res.status(200).json({
      asRenter: renterDocs.map((b) => scopeBookingForUser(b, req.user._id)),
      asOwner: ownerDocs.map((b) => scopeBookingForUser(b, req.user._id))
    });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const getBookingById = async (req, res) => {
  try {
    const booking = await loadPopulated(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }
    const uid = req.user._id.toString();
    if (extractId(booking.renter) !== uid && extractId(booking.owner) !== uid) {
      return res.status(403).json({ message: 'Not authorized to view this booking' });
    }
    const reviews = await Review.find({ booking: booking._id }).populate('reviewer', 'name').lean();
    const myReview = reviews.find((r) => r.reviewer?._id?.toString() === uid) || null;
    const peerReview = reviews.find((r) => r.reviewer?._id?.toString() !== uid) || null;
    return res.status(200).json({
      booking: scopeBookingForUser(booking, req.user._id),
      hasReviewed: Boolean(myReview),
      myReview,
      peerReview
    });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const approveBooking = async (req, res) => {
  try {
    const { booking, isOwner } = await loadParticipantBooking(req);
    if (!isOwner) {
      return res.status(403).json({ message: 'Only the owner can approve this booking' });
    }
    if (booking.status !== 'PENDING') {
      return res.status(400).json({ message: 'Only PENDING bookings can be approved' });
    }

    const { approved, autoDeclined } = await withLock(`item:${booking.item}`, async () => {
      const overlap = await Booking.exists(
        overlapQuery(booking.item, booking.startDate, booking.endDate, BLOCKING_STATUSES, booking._id)
      );
      if (overlap) {
        throw new HttpError(
          409,
          'These dates overlap another approved or live booking. Please reject this request.'
        );
      }

      const { handoverOtp, returnOtp } = generateOtpPair();
      const updated = await transition(
        booking._id,
        { status: 'PENDING' },
        {
          $set: { status: 'APPROVED', handoverOtp, returnOtp, otpFailedAttempts: 0, otpLockedUntil: null },
          $push: {
            timeline: timelineEntry(
              'Booking Approved',
              'Owner approved the request and generated handover & return OTPs.'
            )
          }
        }
      );

      // Any other pending request for the same dates can no longer be fulfilled.
      const conflicting = await Booking.find(
        overlapQuery(booking.item, booking.startDate, booking.endDate, ['PENDING'], booking._id)
      ).select('_id renter owner');
      if (conflicting.length > 0) {
        await Booking.updateMany(
          { _id: { $in: conflicting.map((b) => b._id) }, status: 'PENDING' },
          {
            $set: { status: 'REJECTED' },
            $push: {
              timeline: timelineEntry(
                'Booking Declined Automatically',
                'These dates were confirmed for another renter.'
              )
            }
          }
        );
      }
      return { approved: updated, autoDeclined: conflicting };
    });

    const populated = await loadPopulated(approved._id);
    emitUpdate(req, populated);
    await createAndEmitNotification(req, {
      userId: booking.renter,
      type: 'BOOKING_APPROVED',
      title: 'Booking Approved',
      message: `Your request for ${populated.item?.title || 'item'} was approved. Handover OTP is ready.`,
      link: '/my-rentals',
      bookingId: booking._id
    });

    await Promise.all(
      autoDeclined.map(async (other) => {
        emitUpdate(req, { _id: other._id, renter: other.renter, owner: other.owner, status: 'REJECTED', isPaid: false });
        await createAndEmitNotification(req, {
          userId: other.renter,
          type: 'BOOKING_REJECTED',
          title: 'Dates No Longer Available',
          message: `${populated.item?.title || 'The item'} was booked by someone else for overlapping dates.`,
          link: '/my-rentals',
          bookingId: other._id
        });
      })
    );

    return respond(res, req, populated);
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const rejectBooking = async (req, res) => {
  try {
    const { booking, isOwner } = await loadParticipantBooking(req);
    if (!isOwner) {
      return res.status(403).json({ message: 'Only the owner can reject this booking' });
    }
    if (booking.status !== 'PENDING') {
      return res.status(400).json({ message: 'Only PENDING bookings can be rejected' });
    }

    const reason = cleanReason(req.body?.reason);
    await transition(
      booking._id,
      { status: 'PENDING' },
      {
        $set: { status: 'REJECTED' },
        $push: {
          timeline: timelineEntry(
            'Booking Rejected',
            reason ? `Owner declined the request: "${reason}"` : 'Owner declined the booking request.'
          )
        }
      }
    );

    const populated = await loadPopulated(booking._id);
    emitUpdate(req, populated);
    await createAndEmitNotification(req, {
      userId: booking.renter,
      type: 'BOOKING_REJECTED',
      title: 'Booking Declined',
      message: `Your request for ${populated.item?.title || 'item'} was declined by the owner.${
        reason ? ` Reason: ${reason}` : ''
      }`,
      link: '/my-rentals',
      bookingId: booking._id
    });
    return respond(res, req, populated);
  } catch (err) {
    return sendControllerError(res, err);
  }
};

// Renter may withdraw a PENDING request or cancel an APPROVED booking before
// pickup; the owner may cancel an APPROVED booking before handover.
const cancelBooking = async (req, res) => {
  try {
    const { booking, isRenter, isOwner } = await loadParticipantBooking(req);
    const allowed = isRenter ? ['PENDING', 'APPROVED'] : ['APPROVED'];
    if (!allowed.includes(booking.status)) {
      const hint =
        isOwner && booking.status === 'PENDING'
          ? 'Use Reject to decline a pending request.'
          : 'Bookings can only be cancelled before the handover.';
      return res.status(400).json({ message: hint });
    }

    const reason = cleanReason(req.body?.reason);
    const actor = isRenter ? 'renter' : 'owner';
    await transition(
      booking._id,
      { status: booking.status },
      {
        $set: { status: 'CANCELLED', handoverOtp: '', returnOtp: '' },
        $push: {
          timeline: timelineEntry(
            'Booking Cancelled',
            `Cancelled by the ${actor}${reason ? `: "${reason}"` : '.'}`
          )
        }
      }
    );

    const populated = await loadPopulated(booking._id);
    emitUpdate(req, populated);
    await createAndEmitNotification(req, {
      userId: isRenter ? booking.owner : booking.renter,
      type: 'BOOKING_CANCELLED',
      title: 'Booking Cancelled',
      message: `${req.user.name} cancelled the booking for ${populated.item?.title || 'item'}.${
        reason ? ` Reason: ${reason}` : ''
      }`,
      link: isRenter ? '/incoming-orders' : '/my-rentals',
      bookingId: booking._id
    });
    return respond(res, req, populated);
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const verifyHandover = async (req, res) => {
  try {
    const { booking, isOwner } = await loadParticipantBooking(req);
    if (!isOwner) {
      return res.status(403).json({ message: 'Only the owner can verify handover OTP' });
    }
    if (booking.status !== 'APPROVED') {
      return res.status(400).json({ message: 'Booking must be APPROVED before handover' });
    }
    assertOtpNotLocked(booking);

    const otp = String(req.body?.otp ?? '').trim();
    if (!otp || otp !== booking.handoverOtp) {
      await registerFailedOtp(booking, 'handover');
    }

    await transition(
      booking._id,
      { status: 'APPROVED', handoverOtp: booking.handoverOtp },
      {
        $set: { status: 'LIVE', otpFailedAttempts: 0, otpLockedUntil: null },
        $push: {
          timeline: timelineEntry(
            'Handover Verified',
            'Owner verified the handover OTP. Rental is now active.'
          )
        }
      }
    );

    const populated = await loadPopulated(booking._id);
    emitUpdate(req, populated);
    await createAndEmitNotification(req, {
      userId: booking.renter,
      type: 'HANDOVER_LIVE',
      title: 'Handover Verified — Rental Live',
      message: `Handover OTP verified for ${populated.item?.title || 'item'}. Proceed to payment.`,
      link: `/booking/${booking._id}`,
      bookingId: booking._id
    });
    return respond(res, req, populated);
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const verifyReturn = async (req, res) => {
  try {
    const { booking, isRenter } = await loadParticipantBooking(req);
    if (!isRenter) {
      return res.status(403).json({ message: 'Only the renter can verify return OTP' });
    }
    if (booking.status !== 'LIVE') {
      return res.status(400).json({ message: 'Booking must be LIVE before return' });
    }
    if (!booking.isPaid) {
      return res.status(400).json({ message: 'Payment must be completed before return verification' });
    }
    assertOtpNotLocked(booking);

    const otp = String(req.body?.otp ?? '').trim();
    if (!otp || otp !== booking.returnOtp) {
      await registerFailedOtp(booking, 'return');
    }

    await transition(
      booking._id,
      { status: 'LIVE', isPaid: true, returnOtp: booking.returnOtp },
      {
        $set: { status: 'COMPLETED', otpFailedAttempts: 0, otpLockedUntil: null },
        $push: {
          timeline: timelineEntry(
            'Return Verified & Completed',
            'Renter verified the return OTP. Rental closed and security deposit released.'
          )
        }
      }
    );

    const populated = await loadPopulated(booking._id);
    emitUpdate(req, populated);
    await createAndEmitNotification(req, {
      userId: booking.owner,
      type: 'RETURN_COMPLETED',
      title: 'Rental Completed',
      message: `Return OTP verified for ${populated.item?.title || 'item'}. Order completed.`,
      link: `/booking/${booking._id}`,
      bookingId: booking._id
    });
    return respond(res, req, populated);
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const fastForwardBooking = async (req, res) => {
  try {
    const { booking } = await loadParticipantBooking(req);
    if (booking.status !== 'LIVE') {
      return res.status(400).json({ message: 'Time-travel is only available when booking is LIVE' });
    }

    const { mode } = req.body || {};
    const totalDurationMs = Math.max(1, booking.days || 1) * MS_PER_DAY;
    const startMs = new Date(booking.startDate).getTime();
    const nowMs = Date.now();
    const offsetFor = (targetMs) => Math.max(0, Number(((targetMs - nowMs) / 3600000).toFixed(2)));

    let demoOffsetHours;
    let entry;
    if (mode === 'day') {
      demoOffsetHours = Number(((booking.demoOffsetHours || 0) + 24).toFixed(2));
      entry = timelineEntry('Demo Time-Travel (+24h)', 'Simulated rental clock advanced by 24 hours.');
    } else if (mode === 'half') {
      demoOffsetHours = offsetFor(startMs + totalDurationMs * 0.5);
      entry = timelineEntry('Demo Time-Travel (50%)', 'Simulated rental clock jumped to 50% duration.');
    } else if (mode === 'end') {
      demoOffsetHours = offsetFor(startMs + totalDurationMs);
      entry = timelineEntry('Demo Time-Travel (100%)', 'Simulated rental clock jumped to return window.');
    } else {
      return res.status(400).json({ message: 'Invalid fast-forward mode' });
    }

    await transition(
      booking._id,
      { status: 'LIVE' },
      { $set: { demoOffsetHours }, $push: { timeline: entry } }
    );

    const populated = await loadPopulated(booking._id);
    emitUpdate(req, populated);
    return respond(res, req, populated);
  } catch (err) {
    return sendControllerError(res, err);
  }
};

module.exports = {
  getBookedDates,
  createBooking,
  getMyBookings,
  getBookingById,
  approveBooking,
  rejectBooking,
  cancelBooking,
  verifyHandover,
  verifyReturn,
  fastForwardBooking,
  bookingPopulate,
  emitUpdate,
  pushTimeline,
  timelineEntry,
  loadPopulated
};
