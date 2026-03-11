import rateLimit from 'express-rate-limit';
import utils = require('../utils');

const { toNumber } = utils as {
  toNumber: (value: unknown, fallback: number) => number;
};

const rateLimiter = rateLimit({
  windowMs: toNumber(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
  max: toNumber(process.env.RATE_LIMIT_MAX, 60),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests. Please retry later.'
  }
});

export = rateLimiter;
