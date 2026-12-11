const crypto = require('crypto');
const Razorpay = require('razorpay');
const Booking = require('../models/Booking');
const { formatInr, scopeBookingForUser } = require('../utils/bookingHelpers');
const { createAndEmitNotification } = require('../utils/notify');
const { HttpError, isValidId, sendControllerError } = require('../utils/http');
const { emitUpdate, loadPopulated, timelineEntry } = require('./bookingController');

let razorpayClient = null;

const getRazorpayClient = () => {
  if (!process.env.RZP_KEY_ID || !process.env.RZP_KEY_SECRET) {
    throw new HttpError(503, 'Online payments are not configured on the server (missing Razorpay keys).');
  }
  if (!razorpayClient) {
    razorpayClient = new Razorpay({
      key_id: process.env.RZP_KEY_ID,
      key_secret: process.env.RZP_KEY_SECRET
    });
  }
  return razorpayClient;
};

const safeEqual = (a, b) => {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

const loadRenterBooking = async (req, bookingId) => {
  if (!bookingId) throw new HttpError(400, 'bookingId is required');
  if (!isValidId(bookingId)) throw new HttpError(400, 'Invalid bookingId');
  const booking = await Booking.findById(bookingId);
  if (!booking) throw new HttpError(404, 'Booking not found');
  if (booking.renter.toString() !== req.user._id.toString()) {
    throw new HttpError(403, 'Only the renter can pay for this booking');
  }
  return booking;
};

const createOrder = async (req, res) => {
  try {
    const booking = await loadRenterBooking(req, req.body?.bookingId);
    if (booking.status !== 'LIVE') {
      return res.status(400).json({ message: 'Payment is only allowed when booking is LIVE' });
    }
    if (booking.isPaid) {
      return res.status(400).json({ message: 'Booking is already paid' });
    }

    const razorpay = getRazorpayClient();
    let order;
    try {
      order = await razorpay.orders.create({
        amount: Math.round(booking.totalAmount * 100),
        currency: 'INR',
        receipt: String(booking._id),
        notes: { bookingId: String(booking._id) }
      });
    } catch (rzpErr) {
      const detail = rzpErr?.error?.description || rzpErr?.message || 'unknown error';
      throw new HttpError(502, `Could not create Razorpay order: ${detail}`);
    }

    await Booking.updateOne({ _id: booking._id }, { $set: { razorpayOrderId: order.id } });

    return res.status(200).json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.RZP_KEY_ID
    });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const verifyPayment = async (req, res) => {
  try {
    const { bookingId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    if (!bookingId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ message: 'Missing payment verification details' });
    }
    const booking = await loadRenterBooking(req, bookingId);

    // Idempotent: the same successful payment may be reported twice (retries / two tabs).
    if (booking.isPaid) {
      if (booking.razorpayPaymentId === razorpay_payment_id) {
        const populated = await loadPopulated(booking._id);
        return res.status(200).json({ booking: scopeBookingForUser(populated, req.user._id) });
      }
      return res.status(400).json({ message: 'Booking is already paid' });
    }
    if (booking.status !== 'LIVE') {
      return res.status(400).json({ message: 'Payment is only allowed when booking is LIVE' });
    }
    // The order must be the one we created for *this* booking; otherwise a valid
    // payment for a cheaper booking could be replayed to mark this one as paid.
    if (!booking.razorpayOrderId || booking.razorpayOrderId !== razorpay_order_id) {
      return res.status(400).json({ message: 'Order ID does not match this booking' });
    }
    if (!process.env.RZP_KEY_SECRET) {
      throw new HttpError(503, 'Online payments are not configured on the server.');
    }

    const expectedSignature = crypto
      .createHmac('sha256', process.env.RZP_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (!safeEqual(expectedSignature, razorpay_signature)) {
      return res.status(400).json({ message: 'Invalid payment signature' });
    }

    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, isPaid: false, status: 'LIVE', razorpayOrderId: razorpay_order_id },
      {
        $set: { isPaid: true, razorpayPaymentId: razorpay_payment_id },
        $push: {
          timeline: timelineEntry(
            'Payment Verified (Razorpay)',
            `${formatInr(booking.totalAmount)} paid via Razorpay (${razorpay_payment_id}).`
          )
        }
      },
      { new: true }
    );
    if (!updated) {
      throw new HttpError(409, 'This booking was just updated. Refresh to see its latest status.');
    }

    const populated = await loadPopulated(booking._id);
    emitUpdate(req, populated);
    await createAndEmitNotification(req, {
      userId: booking.owner,
      type: 'PAYMENT_VERIFIED',
      title: 'Payment Received',
      message: `${formatInr(booking.totalAmount)} paid via Razorpay for ${populated.item?.title || 'item'}. Return OTP is ready.`,
      link: `/booking/${booking._id}`,
      bookingId: booking._id
    });
    return res.status(200).json({ booking: scopeBookingForUser(populated, req.user._id) });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

module.exports = { createOrder, verifyPayment };
