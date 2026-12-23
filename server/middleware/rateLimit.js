import rateLimit from 'express-rate-limit';

export function createLoginLimiter({ max = 15, windowMs = 15 * 60 * 1000, message } = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message:
            message ||
            'Too many login attempts. Please wait a few minutes before trying again.',
        },
      });
    },
  });
}

export const adminLoginLimiter = createLoginLimiter({
  max: Number(process.env.ADMIN_LOGIN_RATE_LIMIT || 12),
  windowMs: 15 * 60 * 1000,
  message: 'Too many administrator login attempts. Access temporarily locked for 15 minutes.',
});

export const memberLoginLimiter = createLoginLimiter({
  max: Number(process.env.MEMBER_LOGIN_RATE_LIMIT || 20),
  windowMs: 15 * 60 * 1000,
  message: 'Too many login attempts. Please wait before trying again.',
});
