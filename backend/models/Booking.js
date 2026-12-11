const mongoose = require('mongoose');

const BOOKING_STATUSES = ['PENDING', 'APPROVED', 'LIVE', 'COMPLETED', 'REJECTED', 'CANCELLED'];

const bookingSchema = new mongoose.Schema(
  {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
    renter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    days: { type: Number, required: true, min: 1 },
    // Price snapshot taken at request time so the ledger stays correct even if
    // the owner later edits the listing's rate.
    dailyRate: { type: Number, default: 0, min: 0 },
    baseRent: { type: Number, default: 0, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    rentAmount: { type: Number, required: true, min: 0 },
    securityDeposit: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      default: 'PENDING'
    },
    handoverOtp: { type: String, default: '' },
    returnOtp: { type: String, default: '' },
    otpFailedAttempts: { type: Number, default: 0 },
    otpLockedUntil: { type: Date, default: null },
    isPaid: { type: Boolean, default: false },
    razorpayOrderId: { type: String, default: '' },
    razorpayPaymentId: { type: String, default: '' },
    demoOffsetHours: { type: Number, default: 0 },
    timeline: [
      {
        title: { type: String, required: true },
        description: { type: String, default: '' },
        timestamp: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

bookingSchema.index({ item: 1, status: 1, startDate: 1, endDate: 1 });
bookingSchema.index({ renter: 1, createdAt: -1 });
bookingSchema.index({ owner: 1, createdAt: -1 });

bookingSchema.statics.STATUSES = BOOKING_STATUSES;

module.exports = mongoose.model('Booking', bookingSchema);
