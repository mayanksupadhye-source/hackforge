import { getEnv, validateRuntimeEnv } from './config/env.js';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { startDeadlineScheduler, runDeadlineReminderSweep } from './services/deadlineScheduler.js';

let schedulerStarted = false;

function initSchedulers(intervalMinutes) {
  if (schedulerStarted) return;
  schedulerStarted = true;
  runDeadlineReminderSweep().catch((err) =>
    console.error('[DeadlineScheduler] Initial sweep failed:', err.message)
  );
  startDeadlineScheduler(intervalMinutes);
}

async function connectWithRetry(mongoUri, intervalMinutes) {
  try {
    await connectDB(mongoUri);
    console.log('[HACKFORGE] Connected to MongoDB.');
    initSchedulers(intervalMinutes);
  } catch (err) {
    const isWhitelistOrTls =
      err?.name === 'MongooseServerSelectionError' ||
      String(err?.message || '').includes('tlsv1 alert internal error');
    console.error(`[HACKFORGE DB ERROR] ${err.message}`);
    if (isWhitelistOrTls) {
      console.error(
        '[HACKFORGE HINT] MongoDB Atlas rejected the TLS handshake. Add 0.0.0.0/0 (or your current IP) in MongoDB Atlas -> Security -> Network Access, and ensure your cluster is not paused. Retrying in 15s...'
      );
    }
    setTimeout(() => {
      connectWithRetry(mongoUri, intervalMinutes);
    }, 15000).unref();
  }
}

async function bootstrap() {
  const env = getEnv();
  const warnings = validateRuntimeEnv(env);
  for (const w of warnings) {
    console.warn(`[HACKFORGE WARNING] ${w}`);
  }

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[HACKFORGE] Command Center running on http://localhost:${env.port}`);
  });

  if (env.mongoUri) {
    await connectWithRetry(env.mongoUri, env.deadlineCheckIntervalMinutes);
  } else {
    console.warn('[HACKFORGE] Starting without MONGODB_URI (configure .env to enable persistence).');
  }
}

bootstrap().catch((err) => {
  console.error('[HACKFORGE FATAL]', err);
  process.exit(1);
});
