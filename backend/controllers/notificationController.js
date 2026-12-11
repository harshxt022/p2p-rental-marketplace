const Notification = require('../models/Notification');
const { sendControllerError } = require('../utils/http');

const listNotifications = async (req, res) => {
  try {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(30).lean(),
      Notification.countDocuments({ user: req.user._id, isRead: false })
    ]);
    return res.status(200).json({ notifications, unreadCount });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const markAllRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { user: req.user._id, isRead: false },
      { $set: { isRead: true } }
    );
    return res.status(200).json({ message: 'All notifications marked as read' });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const markOneRead = async (req, res) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: { isRead: true } },
      { new: true }
    );
    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }
    return res.status(200).json({ notification });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

const clearRead = async (req, res) => {
  try {
    const { deletedCount } = await Notification.deleteMany({ user: req.user._id, isRead: true });
    return res.status(200).json({ message: 'Read notifications cleared', deletedCount });
  } catch (err) {
    return sendControllerError(res, err);
  }
};

module.exports = { listNotifications, markAllRead, markOneRead, clearRead };
