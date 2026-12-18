import { Router } from 'express';
import { getServiceFlags } from '../config/env.ts';
import { getDatabaseMode, getStore, isDatabaseReady } from '../db/index.ts';

const router = Router();

router.get('/', async (_req, res) => {
  const ready = isDatabaseReady();
  const mode = getDatabaseMode();
  const flags = getServiceFlags();
  let adminExists = false;

  if (ready) {
    try {
      const count = await getStore().countUsers({ role: 'ADMIN' });
      adminExists = count > 0;
    } catch {
      adminExists = false;
    }
  }

  res.json({
    status: 'ok',
    services: {
      database: {
        configured: true,
        connected: ready,
        mode,
      },
      geminiVision: {
        configured: flags.geminiConfigured,
      },
      emailDelivery: {
        configured: flags.emailConfigured,
      },
      imageStorage: {
        provider: flags.s3Configured ? 's3' : 'local-private',
      },
      adminBootstrap: {
        adminExists,
        envConfigured: flags.adminEnvConfigured,
        needsInitialSetup: ready && !adminExists && !flags.adminEnvConfigured,
      },
    },
  });
});

export default router;
