import http from 'http';
import dotenv from 'dotenv';

dotenv.config();

import app = require('./app');
import logger = require('./config/logger');
import whatsappService = require('./services/whatsappService');
import createSocketServer = require('./socket/socket');
import { toNumber } from './utils';

const start = async () => {
  const createSocketServerFn = createSocketServer as unknown as (
    server: http.Server,
    service: unknown
  ) => unknown;
  const whatsappServiceApi = whatsappService as {
    attachIo: (io: unknown) => void;
    shutdown: () => Promise<void>;
    init: () => Promise<void>;
    scheduleReconnect: () => Promise<void>;
  };

  const server = http.createServer(app);
  const io = createSocketServerFn(server, whatsappServiceApi);
  let isShuttingDown = false;

  whatsappServiceApi.attachIo(io);

  const shutdown = async (signal) => {
    if (isShuttingDown) {
      return;
    }

    isShuttingDown = true;
    logger.info({ signal }, 'Shutdown signal received.');
    await whatsappServiceApi.shutdown();
    server.close(() => {
      logger.info('HTTP server closed.');
      process.exit(signal === 'uncaughtException' ? 1 : 0);
    });
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  process.on('unhandledRejection', (error) => {
    logger.error({ err: error }, 'Unhandled promise rejection.');
  });

  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'Uncaught exception.');
    void shutdown('uncaughtException');
  });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(toNumber(process.env.PORT, 3000), () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    logger.fatal({ err: error }, 'Failed to bind HTTP server.');
    process.exit(1);
  }

  logger.info({ port: toNumber(process.env.PORT, 3000) }, 'Server started.');

  try {
    await whatsappServiceApi.init();
  } catch (error) {
    logger.error({ err: error }, 'WhatsApp initialization failed during startup. Reconnect will be attempted.');
    await whatsappServiceApi.scheduleReconnect();
  }
};

void start();
