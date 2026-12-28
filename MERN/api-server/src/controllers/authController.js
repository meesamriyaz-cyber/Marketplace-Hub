import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { CLEAR_COOKIE_OPTIONS, SESSION_COOKIE_OPTIONS, getJwtSecret } from '../middlewares/security.js';
import { logger } from '../lib/logger.js';

const SALT_ROUNDS = 12;
const TRIAL_DAYS = 7;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function generateToken(user) {
  return jwt.sign({ userId: user._id.toString(), passwordVersion: user.passwordVersion || 0 }, getJwtSecret(), { expiresIn: '7d' });
}

function serializeUser(user) {
  return { id: user._id.toString(), name: user.name, email: user.email, role: user.role, isActive: user.isActive, createdAt: user.createdAt };
}

function ensureTrial(user, now = new Date()) {
  if (user.role !== 'user' || user.trial?.startedAt) return false;
  const expiresAt = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
  user.trial = { startedAt: now, expiresAt };
  return true;
}

export const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    const trimmedName = name.trim();
    const normalizedEmail = email.toLowerCase().trim();
    if (!trimmedName || trimmedName.length > 120) return res.status(400).json({ error: 'Please enter a valid name' });
    if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 200) return res.status(400).json({ error: 'Please enter a valid email address' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (password.length > 128) return res.status(400).json({ error: 'Password is too long' });

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) return res.status(409).json({ error: 'Email already registered' });
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const now = new Date();
    const user = await User.create({ name: trimmedName, email: normalizedEmail, passwordHash, passwordVersion: 0, trial: { startedAt: now, expiresAt: new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000) } });
    const token = generateToken(user);
    res.cookie('token', token, SESSION_COOKIE_OPTIONS);
    return res.status(201).json({ user: serializeUser(user), token });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'Email already registered' });
    }
    next(err);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user || typeof user.passwordHash !== 'string' || !user.passwordHash) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) return res.status(401).json({ error: 'Invalid email or password' });
    if (!user.isActive) return res.status(403).json({ error: 'Account is inactive' });
    if (ensureTrial(user)) {
      try {
        await User.updateOne({ _id: user._id }, { $set: { trial: user.trial } });
      } catch (trialErr) {
        logger.warn({ err: trialErr?.message, userId: user._id?.toString() }, 'Failed to persist trial window on login');
      }
    }
    const token = generateToken(user);
    res.cookie('token', token, SESSION_COOKIE_OPTIONS);
    return res.json({ user: serializeUser(user), token });
  } catch (err) { next(err); }
};

export const me = async (req, res) => res.json({ user: serializeUser(req.user) });

export const logout = async (_req, res) => { res.clearCookie('token', CLEAR_COOKIE_OPTIONS); return res.json({ message: 'Logged out successfully' }); };
