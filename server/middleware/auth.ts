import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.ts';
import { getStore, isDatabaseReady } from '../db/index.ts';

export const SESSION_COOKIE_NAME = 'findit_session';
export const CSRF_COOKIE_NAME = 'findit_csrf';

export interface AuthUserPayload {
  id: string;
  role: 'STUDENT' | 'ADMIN';
  email: string;
  name: string;
  emailVerified: boolean;
  tokenVersion: number;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUserPayload;
    }
  }
}

interface JwtSessionClaims {
  sub: string;
  role: 'STUDENT' | 'ADMIN';
  tv: number;
  iat?: number;
  exp?: number;
}

export function signSessionToken(user: {
  id: string;
  role: 'STUDENT' | 'ADMIN';
  tokenVersion: number;
}): string {
  const payload: JwtSessionClaims = {
    sub: user.id,
    role: user.role,
    tv: user.tokenVersion,
  };
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

function isHttpsRequest(req: Request): boolean {
  const xfProto = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(xfProto) ? xfProto[0] : xfProto;
  return Boolean(req.secure || (proto && proto.split(',')[0].trim() === 'https'));
}

export function setAuthCookies(req: Request, res: Response, token: string): string {
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const maxAgeSec = 7 * 24 * 60 * 60;
  const https = isHttpsRequest(req);

  const sessionAttrs = https
    ? `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
    : `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; SameSite=Lax`;

  const csrfAttrs = https
    ? `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}; Path=/; Max-Age=${maxAgeSec}; Secure; SameSite=None; Partitioned`
    : `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}; Path=/; Max-Age=${maxAgeSec}; SameSite=Lax`;

  res.append('Set-Cookie', sessionAttrs);
  res.append('Set-Cookie', csrfAttrs);
  return csrfToken;
}

export function clearAuthCookies(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const clearSession = https
    ? `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    : `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
  const clearCsrf = https
    ? `${CSRF_COOKIE_NAME}=; Path=/; Max-Age=0; Secure; SameSite=None; Partitioned`
    : `${CSRF_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;

  res.append('Set-Cookie', clearSession);
  res.append('Set-Cookie', clearCsrf);
}

export function requireDb(_req: Request, res: Response, next: NextFunction): void {
  if (!isDatabaseReady()) {
    res.status(503).json({
      error: 'Database is currently unavailable. Please check database configuration.',
      code: 'DATABASE_UNAVAILABLE',
    });
    return;
  }
  next();
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!isDatabaseReady()) {
      res.status(503).json({
        error: 'Database is currently unavailable. Please try again later.',
        code: 'DATABASE_UNAVAILABLE',
      });
      return;
    }

    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (!token || typeof token !== 'string') {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    let decoded: JwtSessionClaims;
    try {
      decoded = jwt.verify(token, env.jwtSecret) as JwtSessionClaims;
    } catch {
      clearAuthCookies(req, res);
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    if (!decoded?.sub || typeof decoded.tv !== 'number') {
      clearAuthCookies(req, res);
      res.status(401).json({ error: 'Invalid session credentials.' });
      return;
    }

    const user = await getStore().findUserById(decoded.sub, false);
    if (!user) {
      clearAuthCookies(req, res);
      res.status(401).json({ error: 'Account not found. Please sign in again.' });
      return;
    }

    if (user.accountStatus !== 'ACTIVE') {
      clearAuthCookies(req, res);
      res.status(403).json({
        error: 'Your account has been suspended. Please contact a campus administrator.',
      });
      return;
    }

    if (user.tokenVersion !== decoded.tv) {
      clearAuthCookies(req, res);
      res.status(401).json({ error: 'Session has been revoked. Please sign in again.' });
      return;
    }

    req.authUser = {
      id: user.id,
      role: user.role,
      email: user.email,
      name: user.name,
      emailVerified: Boolean(user.emailVerified),
      tokenVersion: user.tokenVersion,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: Array<'STUDENT' | 'ADMIN'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
