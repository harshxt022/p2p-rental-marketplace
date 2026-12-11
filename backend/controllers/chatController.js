const mongoose = require('mongoose');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Item = require('../models/Item');
const User = require('../models/User');
const { isValidId, sendControllerError } = require('../utils/http');

const MAX_MESSAGE_LENGTH = 2000;
const MESSAGE_PAGE_SIZE = 300;

const conversationPopulate = [
  { path: 'participants', select: 'name city isVerified' },
  { path: 'item', select: 'title images dailyRate city owner isActive' }
];

const markRead = (conversationId, userId) =>
  Conversation.updateOne(
    { _id: conversationId },
    { $set: { [`lastReadAt.${userId}`]: new Date() } },
    { timestamps: false }
  );

// Unread count per conversation = messages from the other participant newer than
// my lastReadAt for that thread.
const countUnread = async (conversations, userId) => {
  if (conversations.length === 0) return new Map();
  const uid = userId.toString();
  const clauses = conversations.map((c) => {
    const lastRead = c.lastReadAt instanceof Map ? c.lastReadAt.get(uid) : c.lastReadAt?.[uid];
    const clause = { conversation: c._id };
    if (lastRead) clause.createdAt = { $gt: new Date(lastRead) };
    return clause;
  });
  const rows = await Message.aggregate([
    { $match: { sender: { $ne: new mongoose.Types.ObjectId(uid) }, $or: clauses } },
    { $group: { _id: '$conversation', count: { $sum: 1 } } }
  ]);
  return new Map(rows.map((r) => [r._id.toString(), r.count]));
};

const serializeConversation = (conv, unreadMap) => {
  const obj = conv.toObject ? conv.toObject({ flattenMaps: true }) : conv;
  delete obj.lastReadAt;
  obj.unreadCount = unreadMap.get(obj._id.toString()) || 0;
  return obj;
};

const findOrCreateConversation = async (req, res) => {
  try {
    const { participantId, itemId } = req.body || {};
    if (!participantId || !itemId) {
      return res.status(400).json({ message: 'participantId and itemId are required' });
    }
    if (!isValidId(participantId) || !isValidId(itemId)) {
      return res.status(400).json({ message: 'Invalid participantId or itemId' });
    }
    const uid = req.user._id.toString();
    if (participantId.toString() === uid) {
      return res.status(400).json({ message: 'Cannot start a conversation with yourself' });
    }

    const [item, participant] = await Promise.all([
      Item.findById(itemId).select('owner').lean(),
      User.exists({ _id: participantId })
    ]);
    if (!item) return res.status(404).json({ message: 'Item not found' });
    if (!participant) return res.status(404).json({ message: 'User not found' });

    // Every item chat must include the item's owner.
    const ownerId = item.owner.toString();
    if (ownerId !== uid && ownerId !== participantId.toString()) {
      return res.status(403).json({ message: 'Chats about an item must include its owner' });
    }

    let conversation = await Conversation.findOne({
      item: itemId,
      participants: { $all: [req.user._id, participantId], $size: 2 }
    }).populate(conversationPopulate);

    if (!conversation) {
      const created = await Conversation.create({
        participants: [req.user._id, participantId],
        item: itemId,
        lastMessage: ''
      });
      conversation = await Conversation.findById(created._id).populate(conversationPopulate);
    }

    return res.status(200).json({ conversation: serializeConversation(conversation, new Map()) });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const listConversations = async (req, res) => {
  try {
    const conversations = await Conversation.find({ participants: req.user._id })
      .populate(conversationPopulate)
      .sort({ updatedAt: -1 });
    const unreadMap = await countUnread(conversations, req.user._id);
    return res
      .status(200)
      .json({ conversations: conversations.map((c) => serializeConversation(c, unreadMap)) });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const getUnreadCount = async (req, res) => {
  try {
    const conversations = await Conversation.find({ participants: req.user._id }).select('_id lastReadAt');
    const unreadMap = await countUnread(conversations, req.user._id);
    let total = 0;
    unreadMap.forEach((count) => {
      total += count;
    });
    return res.status(200).json({ unreadCount: total, conversationsWithUnread: unreadMap.size });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const loadParticipantConversation = async (req, res) => {
  const conversation = await Conversation.findById(req.params.id);
  if (!conversation) {
    res.status(404).json({ message: 'Conversation not found' });
    return null;
  }
  const isParticipant = conversation.participants.some(
    (p) => p.toString() === req.user._id.toString()
  );
  if (!isParticipant) {
    res.status(403).json({ message: 'Not authorized to access this conversation' });
    return null;
  }
  return conversation;
};

const getMessages = async (req, res) => {
  try {
    const conversation = await loadParticipantConversation(req, res);
    if (!conversation) return undefined;

    const latest = await Message.find({ conversation: conversation._id })
      .populate('sender', 'name')
      .sort({ createdAt: -1 })
      .limit(MESSAGE_PAGE_SIZE)
      .lean();
    await markRead(conversation._id, req.user._id);
    return res.status(200).json({ messages: latest.reverse() });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const markConversationRead = async (req, res) => {
  try {
    const conversation = await loadParticipantConversation(req, res);
    if (!conversation) return undefined;
    await markRead(conversation._id, req.user._id);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const sendMessage = async (req, res) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) {
      return res.status(400).json({ message: 'Message text is required' });
    }
    if (text.length > MAX_MESSAGE_LENGTH) {
      return res
        .status(400)
        .json({ message: `Messages can be at most ${MAX_MESSAGE_LENGTH} characters` });
    }

    const conversation = await loadParticipantConversation(req, res);
    if (!conversation) return undefined;
    const uid = req.user._id.toString();

    const message = await Message.create({
      conversation: conversation._id,
      sender: req.user._id,
      text
    });

    await Conversation.updateOne(
      { _id: conversation._id },
      { $set: { lastMessage: text.slice(0, 200), [`lastReadAt.${uid}`]: new Date() } }
    );

    const populated = await message.populate('sender', 'name');
    const io = req.app.get('io');
    if (io) {
      let emitter = io.to(`chat:${conversation._id.toString()}`).to(`user:${uid}`);
      conversation.participants.forEach((p) => {
        emitter = emitter.to(`user:${p.toString()}`);
      });
      emitter.emit('new_message', {
        conversationId: conversation._id.toString(),
        message: populated
      });
    }

    return res.status(201).json({ message: populated });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

module.exports = {
  findOrCreateConversation,
  listConversations,
  getUnreadCount,
  getMessages,
  markConversationRead,
  sendMessage
};
