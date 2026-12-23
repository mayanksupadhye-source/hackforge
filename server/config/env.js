import dotenv from 'dotenv';

dotenv.config();

export function getEnv() {
  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    isProduction: process.env.NODE_ENV === 'production',
    port: Number(process.env.PORT || 5000),
    clientOrigin: process.env.CLIENT_ORIGIN || '',
    mongoUri: process.env.MONGODB_URI || '',
    jwtSecret: process.env.JWT_SECRET || '',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
    adminJwtExpiresIn: process.env.ADMIN_JWT_EXPIRES_IN || '12h',
    adminUsername: (process.env.ADMIN_USERNAME || 'mayank').trim().toLowerCase(),
    adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '',
    cookieSameSite: process.env.COOKIE_SAME_SITE || 'lax',
    cookieSecure:
      process.env.COOKIE_SECURE !== undefined
        ? process.env.COOKIE_SECURE === 'true'
        : process.env.NODE_ENV === 'production',
    deadlineCheckIntervalMinutes: Number(process.env.DEADLINE_CHECK_INTERVAL_MINUTES || 30),
  };
}

export function validateRuntimeEnv(env) {
  const warnings = [];
  if (!env.jwtSecret || env.jwtSecret.length < 32) {
    if (env.isProduction) {
      throw new Error('FATAL: JWT_SECRET must be set and at least 32 characters in production.');
    }
    warnings.push('JWT_SECRET is missing or short. Set a 64+ character JWT_SECRET in .env.');
  }
  if (!env.adminPasswordHash) {
    warnings.push(
      'ADMIN_PASSWORD_HASH is not set. Admin login will reject all attempts until configured via npm run hash-password.'
    );
  }
  if (!env.mongoUri && env.nodeEnv !== 'test') {
    warnings.push('MONGODB_URI is not set. Configure MongoDB Atlas connection string in .env.');
  }
  return warnings;
}
