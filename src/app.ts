import crypto from 'crypto';

import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';

dotenv.config();

import logger from './config/logger';
import swaggerDocument from './config/swagger';

const ASYNC_METHODS = ['use', 'all', 'get', 'post', 'put', 'patch', 'delete', 'options', 'head'];

const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

function isRouterLike(fn) {
  return typeof fn === 'function' && typeof fn.handle === 'function' && Array.isArray(fn.stack);
}

function wrapHandler(handler) {
  if (typeof handler !== 'function' || handler.length === 4 || isRouterLike(handler)) {
    return handler;
  }

  return asyncHandler(handler);
}

function patchAsyncHandlers(target) {
  for (const method of ASYNC_METHODS) {
    const original = target[method];

    if (typeof original !== 'function') {
      continue;
    }

    target[method] = function patchedMethod(...args) {
      return original.call(this, ...args.map(wrapHandler));
    };
  }
}

patchAsyncHandlers(express.application);

const originalRouter = express.Router;
express.Router = function patchedRouter(...args) {
  const router = originalRouter(...args);
  patchAsyncHandlers(router);
  return router;
};

const healthController = require('./controllers/healthController');
const errorHandler = require('./middleware/errorHandler');
const notFound = require('./middleware/notFound');
const rateLimiter = require('./middleware/rateLimiter');
const apiRoutes = require('./routes');

const app = express();

app.use(
  pinoHttp({
    logger,
    genReqId: (req) => req.headers['x-request-id'] || crypto.randomUUID()
  })
);
app.use(helmet());
app.use(
  cors({
    origin:
      (process.env.ALLOWED_ORIGINS || '*') === '*'
        ? true
        : (process.env.ALLOWED_ORIGINS || '*').split(',').map((origin) => origin.trim()),
    credentials: true
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(rateLimiter);

app.get('/', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'WhatsApp is running.'
  });
});

app.get('/health', healthController.getHealth);
app.get('/docs.json', (_req, res) => {
  res.status(200).json(swaggerDocument);
});
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
app.use(process.env.API_PREFIX || '/api/v1', apiRoutes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
