const express = require('express');
const { createReview, getItemReviews } = require('../controllers/reviewController');
const { protect } = require('../middleware/auth');
const { validateIdParam } = require('../utils/http');

const router = express.Router();

router.param('itemId', validateIdParam);

router.post('/', protect, createReview);
router.get('/item/:itemId', getItemReviews);

module.exports = router;
