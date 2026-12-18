import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { env, getServiceFlags } from '../config/env.ts';
import { getStore } from '../db/index.ts';
import {
  clearAuthCookies,
  CSRF_COOKIE_NAME,
  requireAuth,
  requireDb,
  setAuthCookies,
  signSessionToken,
} from '../middleware/auth.ts';
import { HttpError } from '../middleware/errorHandler.ts';
import { authRateLimiter } from '../middleware/rateLimit.ts';
import { recordAuditLog } from '../services/audit.ts';
import { sendPasswordResetEmail, sendVerificationEmail } from '../services/email.ts';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100),
  email: z.string().trim().email('Enter a valid campus email address.').max(180),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must include at least one letter.')
    .regex(/[0-9]/, 'Password must include at least one number.'),
  studentId: z.string().trim().max(40).optional(),
  department: z.string().trim().max(100).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const adminSetupSchema = z.object({
  name: z.string().trim().min(2, 'Administrator name must be at least 2 characters.').max(100),
  email: z.string().trim().email('Enter a valid administrator email address.').max(180),
  password: z
    .string()
    .min(10, 'Administrator password must be at least 10 characters.')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must include letters.')
    .regex(/[0-9]/, 'Password must include numbers.'),
});

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

router.get('/admin-setup-status', requireDb, async (_req, res, next) => {
  try {
    const adminCount = await getStore().countUsers({ role: 'ADMIN' });
    const flags = getServiceFlags();
    res.json({
      adminExists: adminCount > 0,
      needsInitialSetup: adminCount === 0 && !flags.adminEnvConfigured,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/admin-setup', authRateLimiter, requireDb, async (req, res, next) => {
  try {
    const flags = getServiceFlags();
    if (flags.adminEnvConfigured) {
      throw new HttpError(
        403,
        'Initial administrator provisioning is controlled by environment configuration.'
      );
    }

    const store = getStore();
    const existingAdminCount = await store.countUsers({ role: 'ADMIN' });
    if (existingAdminCount > 0) {
      throw new HttpError(403, 'An administrator account has already been provisioned.');
    }

    const parsed = adminSetupSchema.parse(req.body);
    const normalizedEmail = parsed.email.toLowerCase();

    const existingEmail = await store.findUserByEmail(normalizedEmail);
    if (existingEmail) {
      throw new HttpError(409, 'An account with this email already exists.');
    }

    const passwordHash = await bcrypt.hash(parsed.password, 12);
    const admin = await store.createUser({
      name: parsed.name,
      email: normalizedEmail,
      passwordHash,
      role: 'ADMIN',
      emailVerified: true,
      accountStatus: 'ACTIVE',
      tokenVersion: 1,
    });

    await recordAuditLog({
      actorUserId: admin.id,
      actorRole: 'ADMIN',
      action: 'INITIAL_ADMIN_CLAIMED',
      targetType: 'USER',
      targetId: admin.id,
      metadata: { method: 'first_run_setup' },
    });

    const token = signSessionToken(admin);
    const csrfToken = setAuthCookies(req, res, token);

    res.status(201).json({
      message: 'Initial administrator account created and signed in.',
      csrfToken,
      user: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        emailVerified: admin.emailVerified,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/register', authRateLimiter, requireDb, async (req, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const normalizedEmail = parsed.email.toLowerCase();
    const store = getStore();

    const existing = await store.findUserByEmail(normalizedEmail);
    if (existing) {
      throw new HttpError(409, 'An account with this email address already exists.');
    }

    const passwordHash = await bcrypt.hash(parsed.password, 12);
    const rawVerificationToken = crypto.randomBytes(32).toString('hex');

    const user = await store.createUser({
      name: parsed.name,
      email: normalizedEmail,
      studentId: parsed.studentId || undefined,
      department: parsed.department || undefined,
      passwordHash,
      role: 'STUDENT',
      emailVerified: false,
      emailVerificationTokenHash: hashToken(rawVerificationToken),
      emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
      accountStatus: 'ACTIVE',
      tokenVersion: 1,
    });

    const emailResult = await sendVerificationEmail(user.email, user.name, rawVerificationToken);

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: 'STUDENT',
      action: 'STUDENT_REGISTERED',
      targetType: 'USER',
      targetId: user.id,
      metadata: { emailSent: emailResult.sent },
    });

    if (env.requireEmailVerification && emailResult.configured) {
      res.status(201).json({
        requiresEmailVerification: true,
        emailDelivery: emailResult,
        message: 'Registration successful. Please verify your email address before signing in.',
      });
      return;
    }

    const token = signSessionToken(user);
    const csrfToken = setAuthCookies(req, res, token);

    res.status(201).json({
      requiresEmailVerification: false,
      emailDelivery: emailResult,
      csrfToken,
      message: emailResult.sent
        ? 'Account created. A verification link has been sent to your email.'
        : 'Account created successfully.',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        studentId: user.studentId,
        department: user.department,
        role: user.role,
        emailVerified: user.emailVerified,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authRateLimiter, requireDb, async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const normalizedEmail = parsed.email.toLowerCase();
    const store = getStore();

    const user = await store.findUserByEmail(normalizedEmail, true);
    if (!user || !user.passwordHash) {
      throw new HttpError(401, 'Invalid email address or password.');
    }

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      throw new HttpError(
        429,
        'Account temporarily locked due to repeated failed sign-in attempts. Try again in 15 minutes.'
      );
    }

    if (user.accountStatus !== 'ACTIVE') {
      throw new HttpError(
        403,
        'Your account is currently suspended. Contact a campus administrator for assistance.'
      );
    }

    const passwordValid = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!passwordValid) {
      const nextAttempts = (user.failedLoginAttempts || 0) + 1;
      await store.updateUserById(user.id, {
        failedLoginAttempts: nextAttempts,
        lockUntil: nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : user.lockUntil,
      });
      throw new HttpError(401, 'Invalid email address or password.');
    }

    if (env.requireEmailVerification && !user.emailVerified && user.role !== 'ADMIN') {
      throw new HttpError(
        403,
        'Please verify your email address before signing in. Check your inbox for the verification link.'
      );
    }

    await store.updateUserById(user.id, {
      failedLoginAttempts: 0,
      lockUntil: undefined,
      lastLoginAt: new Date(),
    });

    const token = signSessionToken(user);
    const csrfToken = setAuthCookies(req, res, token);

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'USER_LOGIN',
      targetType: 'USER',
      targetId: user.id,
    });

    res.json({
      csrfToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        studentId: user.studentId,
        department: user.department,
        role: user.role,
        emailVerified: user.emailVerified,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    await getStore().incrementUserTokenVersion(req.authUser!.id);
    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'USER_LOGOUT',
      targetType: 'USER',
      targetId: req.authUser!.id,
    });
    clearAuthCookies(req, res);
    res.json({ message: 'You have been signed out securely.' });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await getStore().findUserById(req.authUser!.id, false);
    if (!user) {
      clearAuthCookies(req, res);
      throw new HttpError(401, 'Session user not found.');
    }
    const existingCsrf = req.cookies?.[CSRF_COOKIE_NAME] || crypto.randomBytes(24).toString('hex');
    res.json({
      csrfToken: existingCsrf,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        studentId: user.studentId,
        department: user.department,
        role: user.role,
        emailVerified: user.emailVerified,
        accountStatus: user.accountStatus,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
  studentId: z.string().trim().max(40).optional(),
  department: z.string().trim().max(100).optional(),
});

router.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    const parsed = profileUpdateSchema.parse(req.body);
    const updated = await getStore().updateUserById(req.authUser!.id, {
      name: parsed.name,
      studentId: parsed.studentId || '',
      department: parsed.department || '',
    });

    if (!updated) throw new HttpError(404, 'User not found.');

    res.json({
      message: 'Profile details updated.',
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        studentId: updated.studentId,
        department: updated.department,
        role: updated.role,
        emailVerified: updated.emailVerified,
      },
    });
  } catch (err) {
    next(err);
  }
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters.')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must include at least one letter.')
    .regex(/[0-9]/, 'Password must include at least one number.'),
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const parsed = changePasswordSchema.parse(req.body);
    const store = getStore();
    const user = await store.findUserById(req.authUser!.id, true);
    if (!user || !user.passwordHash) throw new HttpError(404, 'User not found.');

    const matches = await bcrypt.compare(parsed.currentPassword, user.passwordHash);
    if (!matches) {
      throw new HttpError(400, 'Current password is incorrect.');
    }

    const newHash = await bcrypt.hash(parsed.newPassword, 12);
    const nextTokenVersion = user.tokenVersion + 1;
    await store.updateUserById(user.id, {
      passwordHash: newHash,
      tokenVersion: nextTokenVersion,
    });

    const token = signSessionToken({ id: user.id, role: user.role, tokenVersion: nextTokenVersion });
    const csrfToken = setAuthCookies(req, res, token);

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PASSWORD_CHANGED',
      targetType: 'USER',
      targetId: user.id,
    });

    res.json({
      message: 'Password updated and previous sessions invalidated.',
      csrfToken,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/resend-verification', authRateLimiter, requireAuth, async (req, res, next) => {
  try {
    const store = getStore();
    const user = await store.findUserById(req.authUser!.id, false);
    if (!user) throw new HttpError(404, 'User not found.');
    if (user.emailVerified) {
      res.json({
        message: 'Your email address is already verified.',
        emailDelivery: { sent: false, configured: true },
      });
      return;
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    await store.updateUserById(user.id, {
      emailVerificationTokenHash: hashToken(rawToken),
      emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const emailResult = await sendVerificationEmail(user.email, user.name, rawToken);
    if (!emailResult.configured) {
      res.status(503).json({
        error: 'Email delivery service (SMTP) is not configured on this server.',
        emailDelivery: emailResult,
      });
      return;
    }
    if (!emailResult.sent) {
      res.status(502).json({
        error: emailResult.error || 'Failed to send verification email.',
        emailDelivery: emailResult,
      });
      return;
    }

    res.json({
      message: 'A fresh verification email has been sent to your address.',
      emailDelivery: emailResult,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/verify-email', requireDb, async (req, res, next) => {
  try {
    const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!rawToken) {
      throw new HttpError(400, 'Verification token is missing.');
    }

    const store = getStore();
    const user = await store.findUserByVerificationTokenHash(hashToken(rawToken));
    if (!user) {
      throw new HttpError(400, 'Verification link is invalid or has expired.');
    }

    await store.updateUserById(user.id, {
      emailVerified: true,
      emailVerificationTokenHash: undefined,
      emailVerificationExpires: undefined,
    });

    res.json({ message: 'Your email address has been verified successfully.' });
  } catch (err) {
    next(err);
  }
});

router.post('/forgot-password', authRateLimiter, requireDb, async (req, res, next) => {
  try {
    const email = z.string().trim().email().parse(req.body?.email).toLowerCase();
    const flags = getServiceFlags();
    if (!flags.emailConfigured) {
      res.status(503).json({
        error:
          'Password reset emails cannot be sent because SMTP email credentials are not configured.',
      });
      return;
    }

    const store = getStore();
    const user = await store.findUserByEmail(email, false);
    if (user && user.accountStatus === 'ACTIVE') {
      const rawToken = crypto.randomBytes(32).toString('hex');
      await store.updateUserById(user.id, {
        passwordResetTokenHash: hashToken(rawToken),
        passwordResetExpires: new Date(Date.now() + 30 * 60 * 1000),
      });
      await sendPasswordResetEmail(user.email, user.name, rawToken);
    }

    res.json({
      message: 'If an active account matches that email, a password reset link has been sent.',
    });
  } catch (err) {
    next(err);
  }
});

const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Reset token is invalid.'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters.')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must include letters.')
    .regex(/[0-9]/, 'Password must include numbers.'),
});

router.post('/reset-password', authRateLimiter, requireDb, async (req, res, next) => {
  try {
    const parsed = resetPasswordSchema.parse(req.body);
    const store = getStore();
    const user = await store.findUserByResetTokenHash(hashToken(parsed.token.trim()));

    if (!user) {
      throw new HttpError(400, 'Password reset link is invalid or has expired.');
    }

    const newHash = await bcrypt.hash(parsed.newPassword, 12);
    await store.updateUserById(user.id, {
      passwordHash: newHash,
      passwordResetTokenHash: undefined,
      passwordResetExpires: undefined,
      tokenVersion: user.tokenVersion + 1,
      failedLoginAttempts: 0,
      lockUntil: undefined,
    });

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PASSWORD_RESET_COMPLETED',
      targetType: 'USER',
      targetId: user.id,
    });

    res.json({ message: 'Password has been reset. You may now sign in.' });
  } catch (err) {
    next(err);
  }
});

export default router;
