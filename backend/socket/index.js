const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Conversation = require('../models/Conversation');
const Booking = require('../models/Booking');

const extractId = (val) => {
  if (!val) return '';
  return val._id ? val._id.toString() : val.toString();
};

const isObjectId = (value) =>
  typeof value === 'string' && value.length === 24 && mongoose.isValidObjectId(value);

const setupSocket = (server, app) => {
  const io = new Server(server, {
    cors: {
      origin: process.env.CLIENT_URL,
      credentials: true
    }
  });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      if (!token) {
        return next(new Error('Authentication required'));
      }
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.userId = decoded.id;
      return next();
    } catch (err) {
      return next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    // Re-runs on every (re)connection, so the personal room is always restored.
    socket.join(`user:${socket.userId}`);

    // Room joins are authorised: only participants may listen to a chat or booking.
    socket.on('join_chat', async (conversationId) => {
      if (!isObjectId(conversationId)) return;
      try {
        const allowed = await Conversation.exists({
          _id: conversationId,
          participants: socket.userId
        });
        if (allowed) socket.join(`chat:${conversationId}`);
      } catch {
        // ignore malformed / transient errors
      }
    });

    socket.on('leave_chat', (conversationId) => {
      if (conversationId) {
        socket.leave(`chat:${conversationId}`);
      }
    });

    socket.on('join_booking', async (bookingId) => {
      if (!isObjectId(bookingId)) return;
      try {
        const allowed = await Booking.exists({
          _id: bookingId,
          $or: [{ renter: socket.userId }, { owner: socket.userId }]
        });
        if (allowed) socket.join(`booking:${bookingId}`);
      } catch {
        // ignore malformed / transient errors
      }
    });

    socket.on('leave_booking', (bookingId) => {
      if (bookingId) {
        socket.leave(`booking:${bookingId}`);
      }
    });
  });

  app.set('io', io);
  app.set('emitBookingUpdate', (booking) => {
    const bookingId = extractId(booking._id);
    const renterId = extractId(booking.renter);
    const ownerId = extractId(booking.owner);
    io.to(`booking:${bookingId}`)
      .to(`user:${renterId}`)
      .to(`user:${ownerId}`)
      .emit('booking_updated', {
        bookingId,
        status: booking.status,
        isPaid: booking.isPaid
      });
  });

  return io;
};

module.exports = setupSocket;
