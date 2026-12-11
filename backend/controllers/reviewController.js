const Booking = require('../models/Booking');
const Item = require('../models/Item');
const Review = require('../models/Review');
const User = require('../models/User');
const { createAndEmitNotification } = require('../utils/notify');
const { isValidId, sendControllerError } = require('../utils/http');

const isStarRating = (value) => Number.isInteger(value) && value >= 1 && value <= 5;

const createReview = async (req, res) => {
  try {
    const { bookingId, itemRating, userRating, comment } = req.body || {};
    if (!bookingId || itemRating === undefined || userRating === undefined) {
      return res.status(400).json({ message: 'bookingId, itemRating, and userRating are required' });
    }
    if (!isValidId(bookingId)) {
      return res.status(400).json({ message: 'Invalid bookingId' });
    }

    const numericItemRating = Number(itemRating);
    const numericUserRating = Number(userRating);
    if (!isStarRating(numericItemRating) || !isStarRating(numericUserRating)) {
      return res.status(400).json({ message: 'Ratings must be whole numbers between 1 and 5' });
    }
    const cleanComment = typeof comment === 'string' ? comment.trim() : '';
    if (cleanComment.length > 1000) {
      return res.status(400).json({ message: 'Comment must be at most 1000 characters' });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    const uid = req.user._id.toString();
    const isRenter = booking.renter.toString() === uid;
    const isOwner = booking.owner.toString() === uid;
    if (!isRenter && !isOwner) {
      return res.status(403).json({ message: 'Not authorized to review this booking' });
    }
    if (booking.status !== 'COMPLETED') {
      return res.status(400).json({ message: 'Reviews can only be submitted after COMPLETED status' });
    }

    const existing = await Review.exists({ booking: booking._id, reviewer: req.user._id });
    if (existing) {
      return res.status(409).json({ message: 'You have already reviewed this booking' });
    }

    const reviewee = isRenter ? booking.owner : booking.renter;
    let review;
    try {
      review = await Review.create({
        booking: booking._id,
        reviewer: req.user._id,
        reviewee,
        item: booking.item,
        itemRating: numericItemRating,
        userRating: numericUserRating,
        comment: cleanComment
      });
    } catch (createErr) {
      if (createErr && createErr.code === 11000) {
        return res.status(409).json({ message: 'You have already reviewed this booking' });
      }
      throw createErr;
    }

    await User.findByIdAndUpdate(reviewee, {
      $inc: { ratingSum: numericUserRating, ratingCount: 1 }
    });

    await createAndEmitNotification(req, {
      userId: reviewee,
      type: 'REVIEW_RECEIVED',
      title: 'You received a new review',
      message: `${req.user.name} rated you ${numericUserRating}/5${cleanComment ? `: "${cleanComment.slice(0, 80)}"` : '.'}`,
      link: `/booking/${booking._id}`,
      bookingId: booking._id
    });

    const populated = await review.populate('reviewer', 'name');
    return res.status(201).json({ review: populated });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const getItemReviews = async (req, res) => {
  try {
    const item = await Item.findById(req.params.itemId).select('owner').lean();
    const filter = { item: req.params.itemId };
    if (item) filter.reviewer = { $ne: item.owner };
    const reviews = await Review.find(filter).populate('reviewer', 'name').sort({ createdAt: -1 }).lean();
    return res.status(200).json({ reviews });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

module.exports = { createReview, getItemReviews };
