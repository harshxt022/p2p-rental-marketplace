const express = require('express');
const {
  listNotifications,
  markAllRead,
  markOneRead,
  clearRead
} = require('../controllers/notificationController');
const { protect } = require('../middleware/auth');
const { validateIdParam } = require('../utils/http');

const router = express.Router();

router.param('id', validateIdParam);

router.get('/', protect, listNotifications);
router.patch('/read-all', protect, markAllRead);
router.patch('/:id/read', protect, markOneRead);
router.delete('/read', protect, clearRead);

module.exports = router;
