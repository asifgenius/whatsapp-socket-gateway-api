const { Server } = require('socket.io');

const logger = require('../config/logger');

const createSocketServer = (httpServer, whatsappService) => {
  const io = new Server(httpServer, {
    cors: {
      origin:
        (process.env.ALLOWED_ORIGINS || '*') === '*'
          ? true
          : (process.env.ALLOWED_ORIGINS || '*').split(',').map((origin) => origin.trim()),
      credentials: true
    }
  });

  io.on('connection', (socket) => {
    logger.info({ socketId: socket.id }, 'Socket client connected.');
    const state = whatsappService.getPublicState();
    socket.emit('whatsapp:status', state);

    if (state.currentQrImage) {
      socket.emit('whatsapp:qr', {
        image: state.currentQrImage,
        generatedAt: state.lastQrAt
      });
    }

    socket.on('disconnect', () => {
      logger.info({ socketId: socket.id }, 'Socket client disconnected.');
    });
  });

  return io;
};

module.exports = createSocketServer;
