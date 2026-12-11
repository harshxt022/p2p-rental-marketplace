const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema(
  {
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
    lastMessage: { type: String, default: '' },
    // userId -> last time that participant opened the thread (drives unread badges)
    lastReadAt: { type: Map, of: Date, default: {} }
  },
  { timestamps: true }
);

conversationSchema.index({ participants: 1, updatedAt: -1 });
conversationSchema.index({ item: 1, participants: 1 });

module.exports = mongoose.model('Conversation', conversationSchema);
