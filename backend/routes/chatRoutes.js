const express = require('express');
const {
  findOrCreateConversation,
  listConversations,
  getUnreadCount,
  getMessages,
  markConversationRead,
  sendMessage
} = require('../controllers/chatController');
const { protect } = require('../middleware/auth');
const { validateIdParam } = require('../utils/http');

const router = express.Router();

router.param('id', validateIdParam);

router.post('/', protect, findOrCreateConversation);
router.get('/', protect, listConversations);
router.get('/unread-count', protect, getUnreadCount);
router.get('/:id/messages', protect, getMessages);
router.post('/:id/messages', protect, sendMessage);
router.post('/:id/read', protect, markConversationRead);

module.exports = router;
