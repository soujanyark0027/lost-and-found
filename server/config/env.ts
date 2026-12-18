import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

// Ephemeral fallback ensures no hardcoded static secret exists when JWT_SECRET is not set.
const runtimeEphemeralJwtSecret = crypto.randomBytes(32).toString('hex');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 3000),
  appUrl: (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  jwtSecret: (process.env.JWT_SECRET || '').trim() || runtimeEphemeralJwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  adminBootstrapEmail: (process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase(),
  adminBootstrapPassword: process.env.ADMIN_BOOTSTRAP_PASSWORD || '',
  smtpHost: (process.env.SMTP_HOST || '').trim(),
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: (process.env.SMTP_USER || '').trim(),
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom: (process.env.SMTP_FROM || 'FINDIT Campus Desk <noreply@campus.edu>').trim(),
  requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
  matchThreshold: Math.min(95, Math.max(30, Number(process.env.MATCH_THRESHOLD || 55))),
  storageProvider: (process.env.STORAGE_PROVIDER || 'local').trim().toLowerCase(),
  s3Bucket: (process.env.S3_BUCKET || '').trim(),
  s3Region: (process.env.S3_REGION || '').trim(),
  s3Endpoint: (process.env.S3_ENDPOINT || '').trim(),
  s3AccessKeyId: (process.env.S3_ACCESS_KEY_ID || '').trim(),
  s3SecretAccessKey: (process.env.S3_SECRET_ACCESS_KEY || '').trim(),
};

export function getServiceFlags() {
  return {
    databaseConfigured: Boolean(env.mongodbUri),
    geminiConfigured: Boolean(env.geminiApiKey),
    emailConfigured: Boolean(env.smtpHost && env.smtpUser && env.smtpPass),
    s3Configured: Boolean(
      env.storageProvider === 's3' &&
        env.s3Bucket &&
        env.s3Region &&
        env.s3AccessKeyId &&
        env.s3SecretAccessKey
    ),
    adminEnvConfigured: Boolean(env.adminBootstrapEmail && env.adminBootstrapPassword),
  };
}
