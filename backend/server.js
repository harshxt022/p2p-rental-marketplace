const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const multer = require('multer');

dotenv.config({ path: path.join(__dirname, '.env') });

const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const itemRoutes = require('./routes/itemRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const chatRoutes = require('./routes/chatRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const setupSocket = require('./socket');
const { isCloudinaryConfigured } = require('./config/cloudinary');

// Photos now live on Cloudinary. This folder is only served so listings created
// before the switch keep their images until they are migrated
// (npm run migrate:images) or re-seeded.
const legacyUploadsDir = path.join(__dirname, 'uploads');

const app = express();
const server = http.createServer(app);
setupSocket(server, app);

app.disable('x-powered-by');
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(
  '/uploads',
  express.static(legacyUploadsDir, {
    maxAge: '7d',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
  })
);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', imageStorage: isCloudinaryConfigured() ? 'cloudinary' : 'not-configured' });
});

app.use('/api/auth', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/chats', chatRoutes);
app.use('/api/notifications', notificationRoutes);

app.use('/api', (req, res) => {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const messages = {
      LIMIT_FILE_SIZE: 'Each image must be 5MB or smaller',
      LIMIT_FILE_COUNT: 'You can upload at most 4 images',
      LIMIT_UNEXPECTED_FILE: 'You can upload at most 4 images'
    };
    return res.status(400).json({ message: messages[err.code] || err.message });
  }
  if (err && err.code === 'INVALID_FILE_TYPE') {
    return res.status(400).json({ message: err.message });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Malformed JSON body' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Request body is too large' });
  }
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  return res.status(status).json({ message: err.message || 'Internal server error' });
});

const assertEnv = () => {
  const missing = ['MONGO_URI', 'JWT_SECRET'].filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')} (see backend/.env)`);
  }
  if (!process.env.RZP_KEY_ID || !process.env.RZP_KEY_SECRET) {
    console.warn('Razorpay keys (RZP_KEY_ID / RZP_KEY_SECRET) are not set: online payments will be unavailable.');
  }
  if (!isCloudinaryConfigured()) {
    console.warn(
      'Cloudinary keys (CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET) are not set: photo uploads will be unavailable.'
    );
  }
};

const startServer = async () => {
  assertEnv();
  await connectDB();
  const port = process.env.PORT || 5000;
  server.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
};

if (require.main === module) {
  startServer().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { app, server, startServer };
