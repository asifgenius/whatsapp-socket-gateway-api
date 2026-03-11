import type { ErrorRequestHandler } from 'express';
import type { AppErrorLike, ErrorResponsePayload, LoggedRequest } from './types';

const logger = require('../config/logger');

const errorHandler: ErrorRequestHandler = (err: AppErrorLike, req, res, _next) => {
  const statusCode = err.statusCode || 500;
  const payload: ErrorResponsePayload = {
    success: false,
    message: err.message || 'Internal server error.'
  };

  if (err.details) {
    payload.details = err.details;
  }

  const typedReq = req as typeof req & LoggedRequest;
  const requestLogger = typedReq.log || logger;
  requestLogger.error(
    {
      err,
      statusCode,
      path: typedReq.originalUrl,
      method: typedReq.method
    },
    'Request failed.'
  );

  res.status(statusCode).json(payload);
};

module.exports = errorHandler;
