const mongoose = require('mongoose');

const isValidId = (value) =>
  typeof value === 'string' || value instanceof mongoose.Types.ObjectId
    ? mongoose.isValidObjectId(value) && String(value).length === 24
    : false;

// Escapes user-supplied text so it can be used safely inside a RegExp
// (prevents crashes on input like "C++" and catastrophic-backtracking patterns).
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toNumber = (value) => {
  if (value === null || value === undefined || value === '') return NaN;
  return Number(value);
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const sendControllerError = (res, err) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message });
  }
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ message: `Invalid value for ${err.path}` });
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    return res.status(400).json({ message: first ? first.message : 'Validation failed' });
  }
  if (err && err.code === 11000) {
    return res.status(409).json({ message: 'This record already exists' });
  }
  console.error(err);
  return res.status(500).json({ message: err.message || 'Internal server error' });
};

// router.param handler: rejects malformed ObjectIds with 400 instead of a 500 CastError.
const validateIdParam = (req, res, next, value) => {
  if (!isValidId(value)) {
    return res.status(400).json({ message: 'Invalid id' });
  }
  return next();
};

module.exports = { isValidId, escapeRegex, toNumber, HttpError, sendControllerError, validateIdParam };
