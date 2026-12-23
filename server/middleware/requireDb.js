import mongoose from 'mongoose';
import { AppError } from '../utils/errors.js';

export function requireDatabase(_req, _res, next) {
  if (mongoose.connection.readyState !== 1) {
    return next(
      new AppError(
        'Database is not connected. Set MONGODB_URI in .env to enable persistent storage.',
        503,
        'DATABASE_UNAVAILABLE'
      )
    );
  }
  next();
}
