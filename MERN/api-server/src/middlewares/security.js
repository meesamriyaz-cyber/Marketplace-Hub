import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { logger } from '../lib/logger.js';

let fallbackJwtSecret = null;

export function getJwtSecret() {
  const configured = process.env.JWT_SECRET;
  if (configured && configured.trim().length > 0) {
    return configured;
  }
  if (!fallbackJwtSecret) {
    fallbackJwtSecret = crypto.randomBytes(32).toString('hex');
    logger.warn('JWT_SECRET not set — using an ephemeral in-memory secret for this process.');
  }
  return fallbackJwtSecret;
}

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none',
  partitioned: true,
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

export const CLEAR_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none',
  partitioned: true,
};

export function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

export function isValidHttpUrl(value) {
  if (value === undefined || value === null || value === '') return true;
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

export function extractAllowedHosts(req) {
  const hosts = new Set();
  const forwardedHost = req.get('x-forwarded-host');
  const host = req.get('host');
  if (forwardedHost) {
    for (const part of forwardedHost.split(',')) {
      const cleaned = part.trim().toLowerCase();
      if (cleaned) hosts.add(cleaned);
    }
  }
  if (host) hosts.add(host.trim().toLowerCase());
  return hosts;
}

export function isOriginAllowed(origin, req) {
  if (!origin) return true;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const originHost = parsed.host.toLowerCase();
  const allowedHosts = extractAllowedHosts(req);
  if (allowedHosts.has(originHost)) return true;

  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return extra.includes(origin);
}

export function verifyCsrfOrigin(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();

  const authHeader = req.headers.authorization;
  const usingBearer = typeof authHeader === 'string' && authHeader.startsWith('Bearer ');
  const hasCookie = Boolean(req.cookies?.token);

  if (usingBearer || !hasCookie) return next();

  if (req.get('x-requested-with')) return next();

  const origin = req.get('origin');
  if (origin && isOriginAllowed(origin, req)) return next();

  return res.status(403).json({ error: 'Cross-site request blocked' });
}

const buckets = new Map();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
}, 5 * 60 * 1000);
if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

export function rateLimit({ windowMs = 60_000, max = 30, keyPrefix = 'global' } = {}) {
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    let entry = buckets.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;

    if (entry.count > max) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ error: 'Too many requests, please try again later.' });
    }

    next();
  };
}
