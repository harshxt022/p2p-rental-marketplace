const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 3000 },
    category: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    dailyRate: { type: Number, required: true, min: 1 },
    securityDeposit: { type: Number, required: true, min: 0 },
    images: { type: [String], default: [] },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

itemSchema.index({ isActive: 1, city: 1, category: 1, createdAt: -1 });
itemSchema.index({ owner: 1, createdAt: -1 });

module.exports = mongoose.model('Item', itemSchema);
