import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import { getEnv } from './config/env.js';
import { errorHandler } from './utils/errors.js';
import publicRoutes from './routes/publicRoutes.js';
import authRoutes from './routes/authRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import workspaceRoutes from './routes/workspaceRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

export function createApp() {
  const env = getEnv();
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: ["'self'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = env.clientOrigin
    ? env.clientOrigin.split(',').map((o) => o.trim()).filter(Boolean)
    : [];

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(cookieParser());

  // Defense-in-depth Origin/Referer validation on mutating requests when Origin is present
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    const hostHeader = req.get('x-forwarded-host') || req.get('host');
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    const sameOriginHttp = hostHeader ? `http://${hostHeader}` : '';
    const sameOriginHttps = hostHeader ? `https://${hostHeader}` : '';

    if (
      origin &&
      allowedOrigins.length > 0 &&
      !allowedOrigins.includes(origin) &&
      origin !== `${proto}://${hostHeader}` &&
      origin !== sameOriginHttp &&
      origin !== sameOriginHttps
    ) {
      return res.status(403).json({
        success: false,
        error: { code: 'CSRF_ORIGIN_MISMATCH', message: 'Cross-origin request blocked.' },
      });
    }
    next();
  });

  // Serve Lucide UMD locally from node_modules so icons always work even offline
  app.use(
    '/vendor/lucide.min.js',
    express.static(path.join(ROOT_DIR, 'node_modules', 'lucide', 'dist', 'umd', 'lucide.min.js'))
  );

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      status: 'operational',
      databaseConnected: mongoose.connection.readyState === 1,
      timestamp: new Date().toISOString(),
    });
  });

  // API Routes
  app.use('/api/public', publicRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/workspaces', workspaceRoutes);
  app.use('/api/notifications', notificationRoutes);

  // Unknown API endpoints return structured 404 JSON
  app.use('/api', (_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'API endpoint not found.' },
    });
  });

  // Static frontend assets
  app.use(express.static(PUBLIC_DIR));

  // SPA history fallback for clean client routes
  app.get('*', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  app.use(errorHandler);
  return app;
}
