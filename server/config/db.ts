import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from './env.ts';

let lastConnectionError: string | null = null;
let isConnecting = false;

export function isDbConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

export function getDbStatus() {
  return {
    configured: Boolean(env.mongodbUri),
    connected: isDbConnected(),
    readyState: mongoose.connection.readyState,
    lastError: lastConnectionError,
  };
}

export async function connectDatabase(): Promise<boolean> {
  if (!env.mongodbUri) {
    lastConnectionError = 'MONGODB_URI is not configured.';
    return false;
  }

  if (isDbConnected()) {
    return true;
  }

  if (isConnecting) {
    return false;
  }

  isConnecting = true;
  try {
    mongoose.set('strictQuery', true);
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 6000,
      socketTimeoutMS: 20000,
      maxPoolSize: 10,
    });
    lastConnectionError = null;
    console.log('[FINDIT] Connected to MongoDB Atlas.');
    return true;
  } catch (err) {
    lastConnectionError =
      err instanceof Error ? 'Unable to reach MongoDB cluster.' : 'Database connection error.';
    console.error('[FINDIT] MongoDB connection failed:', err instanceof Error ? err.message : 'Unknown error');
    return false;
  } finally {
    isConnecting = false;
  }
}

export async function bootstrapAdminFromEnv(): Promise<void> {
  if (!isDbConnected() || !env.adminBootstrapEmail || !env.adminBootstrapPassword) {
    return;
  }

  if (env.adminBootstrapPassword.length < 10) {
    console.warn('[FINDIT] ADMIN_BOOTSTRAP_PASSWORD must be at least 10 characters; skipping bootstrap.');
    return;
  }

  const { User } = await import('../models/User.ts');
  const { AuditLog } = await import('../models/AuditLog.ts');

  const existing = await User.findOne({ email: env.adminBootstrapEmail });
  if (existing) {
    if (existing.role !== 'ADMIN') {
      existing.role = 'ADMIN';
      existing.emailVerified = true;
      existing.accountStatus = 'ACTIVE';
      await existing.save();
    }
    return;
  }

  const passwordHash = await bcrypt.hash(env.adminBootstrapPassword, 12);
  const admin = await User.create({
    name: 'Campus Administrator',
    email: env.adminBootstrapEmail,
    passwordHash,
    role: 'ADMIN',
    emailVerified: true,
    accountStatus: 'ACTIVE',
    tokenVersion: 1,
  });

  await AuditLog.create({
    actorUserId: admin._id,
    actorRole: 'ADMIN',
    action: 'ADMIN_ENV_BOOTSTRAPPED',
    targetType: 'USER',
    targetId: String(admin._id),
    metadata: { method: 'environment_bootstrap' },
  });

  console.log(`[FINDIT] Provisioned administrator account for ${env.adminBootstrapEmail}.`);
}
