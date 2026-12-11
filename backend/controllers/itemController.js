const Item = require('../models/Item');
const Review = require('../models/Review');
const Booking = require('../models/Booking');
const { CATEGORIES, CITIES } = require('../utils/catalog');
const { escapeRegex, toNumber, sendControllerError } = require('../utils/http');
const { uploadItemImages, deleteImages } = require('../utils/imageStorage');

const OWNER_PUBLIC_FIELDS = 'name city isVerified ratingSum ratingCount';
const MAX_PRICE = 1000000;

const SORTS = {
  newest: { createdAt: -1 },
  price_asc: { dailyRate: 1, createdAt: -1 },
  price_desc: { dailyRate: -1, createdAt: -1 }
};

// Validates and normalises listing fields. `partial` allows omitted fields (updates).
const parseItemInput = (body, { partial = false } = {}) => {
  const out = {};
  const str = (key, max) => {
    const value = body[key];
    if (value === undefined) {
      if (!partial) throw new Error(`${key} is required`);
      return;
    }
    if (typeof value !== 'string' || !value.trim()) throw new Error(`${key} cannot be empty`);
    if (value.trim().length > max) throw new Error(`${key} must be at most ${max} characters`);
    out[key] = value.trim();
  };
  const money = (key, min, label) => {
    const value = body[key];
    if (value === undefined || value === '') {
      if (!partial) throw new Error(`${label} is required`);
      return;
    }
    const num = toNumber(value);
    if (!Number.isFinite(num) || num < min || num > MAX_PRICE) {
      throw new Error(`${label} must be a number between ${min} and ${MAX_PRICE}`);
    }
    out[key] = Math.round(num);
  };

  str('title', 120);
  str('description', 3000);
  str('category', 60);
  str('city', 60);
  money('dailyRate', 1, 'Daily rate');
  money('securityDeposit', 0, 'Security deposit');

  if (out.category && !CATEGORIES.includes(out.category)) throw new Error('Unknown category');
  if (out.city && !CITIES.includes(out.city)) throw new Error('Unknown city');
  return out;
};

const listItems = async (req, res) => {
  try {
    const { q, category, city, owner, sort } = req.query;
    const filter = {};

    if (owner === 'me') {
      if (!req.user) {
        return res.status(401).json({ message: 'Authentication required' });
      }
      filter.owner = req.user._id;
    } else {
      filter.isActive = true;
      if (req.user) {
        filter.owner = { $ne: req.user._id };
      }
    }

    if (typeof category === 'string' && category && category !== 'All') {
      filter.category = category;
    }
    if (typeof city === 'string' && city && city !== 'All' && city !== 'All Cities') {
      filter.city = city;
    }
    if (typeof q === 'string' && q.trim()) {
      const regex = new RegExp(escapeRegex(q.trim().slice(0, 100)), 'i');
      filter.$or = [{ title: regex }, { description: regex }, { category: regex }];
    }

    const items = await Item.find(filter)
      .populate('owner', OWNER_PUBLIC_FIELDS)
      .sort(SORTS[sort] || SORTS.newest)
      .lean();

    return res.status(200).json({ items });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const getItemById = async (req, res) => {
  try {
    // Owner phone/email are deliberately not exposed on this public endpoint.
    const item = await Item.findById(req.params.id).populate('owner', OWNER_PUBLIC_FIELDS);
    if (!item) {
      return res.status(404).json({ message: 'Item not found' });
    }
    // Only renters' reviews describe the item; the owner's review is about the renter.
    const reviews = await Review.find({ item: item._id, reviewer: { $ne: item.owner?._id } })
      .populate('reviewer', 'name')
      .sort({ createdAt: -1 })
      .lean();

    const ratingCount = reviews.length;
    const ratingAvg = ratingCount
      ? Number((reviews.reduce((sum, r) => sum + r.itemRating, 0) / ratingCount).toFixed(1))
      : null;

    return res.status(200).json({ item, reviews, itemRating: { average: ratingAvg, count: ratingCount } });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const createItem = async (req, res) => {
  let fields;
  try {
    fields = parseItemInput(req.body || {});
  } catch (validationErr) {
    return res.status(400).json({ message: validationErr.message });
  }

  // Photos are only sent to Cloudinary once the listing itself is valid.
  let images = [];
  try {
    images = await uploadItemImages(req.files);
    const item = await Item.create({ ...fields, owner: req.user._id, images });
    const populated = await item.populate('owner', OWNER_PUBLIC_FIELDS);
    return res.status(201).json({ item: populated });
  } catch (err) {
    deleteImages(images);
    return sendControllerError(res, err);
  }
};

const updateItem = async (req, res) => {
  let newImages = [];
  try {
    const item = await Item.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ message: 'Item not found' });
    }
    if (item.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to update this item' });
    }

    let fields;
    try {
      fields = parseItemInput(req.body || {}, { partial: true });
    } catch (validationErr) {
      return res.status(400).json({ message: validationErr.message });
    }
    Object.assign(item, fields);

    const { isActive } = req.body || {};
    if (typeof isActive === 'boolean') item.isActive = isActive;
    if (isActive === 'true' || isActive === 'false') item.isActive = isActive === 'true';

    let replacedImages = [];
    if (req.files && req.files.length > 0) {
      newImages = await uploadItemImages(req.files);
      replacedImages = [...item.images];
      item.images = newImages;
    }

    await item.save();
    deleteImages(replacedImages);
    const populated = await item.populate('owner', OWNER_PUBLIC_FIELDS);
    return res.status(200).json({ item: populated });
  } catch (err) {
    deleteImages(newImages);
    return sendControllerError(res, err);
  }
};

const deleteItem = async (req, res) => {
  try {
    const item = await Item.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ message: 'Item not found' });
    }
    if (item.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to delete this item' });
    }
    if (req.query.permanent === 'true') {
      const hasActiveBookings = await Booking.exists({
        item: item._id,
        status: { $in: ['PENDING', 'APPROVED', 'LIVE'] }
      });
      if (hasActiveBookings) {
        return res.status(409).json({
          message: 'Cannot permanently delete an item with active or pending bookings. Pause it instead.'
        });
      }
      await Item.findByIdAndDelete(item._id);
      deleteImages(item.images);
      return res.status(200).json({ message: 'Item permanently deleted', deletedId: item._id });
    }
    item.isActive = false;
    await item.save();
    return res.status(200).json({ message: 'Item deactivated' });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

module.exports = { listItems, getItemById, createItem, updateItem, deleteItem };
