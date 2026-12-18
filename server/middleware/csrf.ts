import type { NextFunction, Request, Response } from 'express';
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from './auth.ts';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function csrfProtection(req: Request, res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  // Verify Origin against Host / X-Forwarded-Host when Origin header is present
  const originHeader = req.headers.origin;
  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      const forwardedHost = req.headers['x-forwarded-host'];
      const hostHeader = Array.isArray(forwardedHost)
        ? forwardedHost[0]
        : forwardedHost || req.headers.host || '';
      const expectedHost = hostHeader.split(',')[0].trim().toLowerCase();

      if (expectedHost && originHost !== expectedHost) {
        res.status(403).json({ error: 'Cross-origin request rejected by security policy.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
  }

  // For cookie-authenticated mutating requests, require matching double-submit CSRF token or X-Requested-With
  const hasSessionCookie = Boolean(req.cookies?.[SESSION_COOKIE_NAME]);
  if (hasSessionCookie) {
    const csrfCookie = req.cookies?.[CSRF_COOKIE_NAME];
    const csrfHeader = req.headers['x-csrf-token'];
    const requestedWith = req.headers['x-requested-with'];

    const headerToken = Array.isArray(csrfHeader) ? csrfHeader[0] : csrfHeader;
    const validDoubleSubmit = Boolean(csrfCookie && headerToken && csrfCookie === headerToken);
    const validCustomHeader = requestedWith === 'XMLHttpRequest' || requestedWith === 'FINDIT-SPA';

    if (!validDoubleSubmit && !validCustomHeader) {
      res.status(403).json({ error: 'Missing or invalid CSRF verification token.' });
      return;
    }
  }

  next();
}
