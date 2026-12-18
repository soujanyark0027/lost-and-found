import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { bootstrapAdminFromEnv } from './server/config/db.ts';
import { env } from './server/config/env.ts';
import { initializeDataStore, isDatabaseReady } from './server/db/index.ts';
import { csrfProtection } from './server/middleware/csrf.ts';
import { errorHandler, HttpError } from './server/middleware/errorHandler.ts';
import { apiRateLimiter } from './server/middleware/rateLimit.ts';
import adminRoutes from './server/routes/admin.ts';
import authRoutes from './server/routes/auth.ts';
import chatRoutes from './server/routes/chat.ts';
import healthRoutes from './server/routes/health.ts';
import matchRoutes from './server/routes/matches.ts';
import notificationRoutes from './server/routes/notifications.ts';
import reportRoutes from './server/routes/reports.ts';
import studentRoutes from './server/routes/student.ts';
import { expireOldReports, processRetryQueue } from './server/services/matchingEngine.ts';
import { ensurePrivateStorageDir } from './server/services/storage.ts';

export async function createApp(options?: { sqlitePath?: string }) {
  const app = express();
  app.set('trust proxy', 1);

  await ensurePrivateStorageDir();
  await initializeDataStore(options);

  if (env.mongodbUri && !options?.sqlitePath) {
    await bootstrapAdminFromEnv();
  }

  // Security headers (frameguard disabled so AI Studio preview iframe works safely)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  const allowedOrigins = new Set<string>([
    env.appUrl,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.has(origin) || origin.endsWith('.run.app')) {
          callback(null, true);
          return;
        }
        callback(new HttpError(403, 'CORS origin rejected.'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  app.use('/api', apiRateLimiter);
  app.use('/api', csrfProtection);

  // API Routes
  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/student', studentRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/matches', matchRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/admin', adminRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(errorHandler);

  const distDir = path.resolve(process.cwd(), 'dist');
  if (env.nodeEnv !== 'production' && !options?.sqlitePath) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

async function startServer() {
  const app = await createApp();

  const maintenanceInterval = setInterval(async () => {
    if (!isDatabaseReady()) return;
    try {
      await processRetryQueue();
      await expireOldReports();
    } catch {
      // Safe background failure handling
    }
  }, 60 * 1000);
  maintenanceInterval.unref();

  app.listen(env.port, '0.0.0.0', () => {
    console.log(`[FINDIT] Server listening on http://0.0.0.0:${env.port}`);
  });
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]).endsWith('server.ts');

if (isDirectExecution) {
  startServer().catch((err) => {
    console.error('[FINDIT] Fatal startup error:', err instanceof Error ? err.message : 'Unknown');
    process.exit(1);
  });
}
