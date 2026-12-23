import { getEnv } from '../server/config/env.js';
import { connectDB } from '../server/config/db.js';
import { createApp } from '../server/app.js';

const app = createApp();

export default async function handler(req, res) {
  const env = getEnv();
  if (env.mongoUri && !req.url?.startsWith('/api/health')) {
    try {
      await connectDB(env.mongoUri);
    } catch (err) {
      console.error('[HACKFORGE VERCEL DB ERROR]', err.message);
      return res.status(503).json({
        success: false,
        error: {
          code: 'DATABASE_CONNECTION_FAILED',
          message: 'Unable to connect to MongoDB Atlas. Check MONGODB_URI and IP network access.',
        },
      });
    }
  }
  return app(req, res);
}
