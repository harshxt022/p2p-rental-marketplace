const crypto = require('crypto');

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const LONG_RENTAL_DAYS = 7;
const LONG_RENTAL_DISCOUNT = 0.1;

// Contact details (phone/email) of the other party are only revealed once the
// owner has accepted the request.
const CONTACT_VISIBLE_STATUSES = ['APPROVED', 'LIVE', 'COMPLETED'];

const normalizeUtcDate = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
};

const getTodayUtc = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

const calcBookingAmounts = (startDate, endDate, dailyRate, securityDeposit) => {
  const days = Math.round((endDate.getTime() - startDate.getTime()) / MS_PER_DAY) + 1;
  const baseRent = days * dailyRate;
  const discountAmount = days >= LONG_RENTAL_DAYS ? Math.round(baseRent * LONG_RENTAL_DISCOUNT) : 0;
  const rentAmount = baseRent - discountAmount;
  const totalAmount = rentAmount + securityDeposit;
  return { days, dailyRate, baseRent, discountAmount, rentAmount, securityDeposit, totalAmount };
};

const generateOtp = () => String(crypto.randomInt(1000, 10000));

const generateOtpPair = () => {
  const handoverOtp = generateOtp();
  let returnOtp = generateOtp();
  while (returnOtp === handoverOtp) {
    returnOtp = generateOtp();
  }
  return { handoverOtp, returnOtp };
};

const formatInr = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`;

const extractId = (val) => {
  if (!val) return '';
  return val._id ? val._id.toString() : val.toString();
};

const isPopulatedDoc = (val) =>
  Boolean(val && typeof val === 'object' && val._bsontype !== 'ObjectId' && val._id);

const withoutContact = (person) => {
  if (!isPopulatedDoc(person)) return person;
  const copy = { ...person };
  delete copy.phone;
  delete copy.email;
  return copy;
};

const scopeBookingForUser = (booking, userId) => {
  const obj = booking.toObject ? booking.toObject() : { ...booking };
  const uid = userId.toString();
  const renterId = extractId(obj.renter);
  const ownerId = extractId(obj.owner);

  if (!(renterId === uid && obj.status === 'APPROVED')) {
    delete obj.handoverOtp;
  }
  if (!(ownerId === uid && obj.status === 'LIVE' && obj.isPaid === true)) {
    delete obj.returnOtp;
  }
  delete obj.otpFailedAttempts;
  delete obj.otpLockedUntil;

  if (!CONTACT_VISIBLE_STATUSES.includes(obj.status)) {
    if (renterId === uid) obj.owner = withoutContact(obj.owner);
    if (ownerId === uid) obj.renter = withoutContact(obj.renter);
  }
  return obj;
};

module.exports = {
  MS_PER_DAY,
  normalizeUtcDate,
  getTodayUtc,
  calcBookingAmounts,
  generateOtp,
  generateOtpPair,
  extractId,
  formatInr,
  scopeBookingForUser
};
