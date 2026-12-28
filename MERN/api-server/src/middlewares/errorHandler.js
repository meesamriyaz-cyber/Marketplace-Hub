import { logger } from '../lib/logger.js';

export const errorHandler = (err, req, res, next) => {
  if (err?.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid identifier' });
  }
  if (err?.name === 'ValidationError') {
    const message = Object.values(err.errors || {}).map((item) => item.message).join(' ') || 'Validation failed';
    return res.status(400).json({ error: message });
  }

  const statusCode = err?.statusCode || err?.status || 500;

  if (statusCode < 500) {
    return res.status(statusCode).json({ error: err?.message || 'Request failed' });
  }

  logger.error({ err: err?.message, path: req?.path, method: req?.method }, 'Unhandled server error');
  return res.status(500).json({ error: 'Internal Server Error' });
};
