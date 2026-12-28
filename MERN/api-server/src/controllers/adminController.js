import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { Product } from '../models/Product.js';
import { User } from '../models/User.js';
import { Order } from '../models/Order.js';
import { License } from '../models/License.js';
import { isValidHttpUrl, isValidObjectId } from '../middlewares/security.js';

const SALT_ROUNDS = 12;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_ROLES = ['user', 'admin', 'super_admin'];
const ALLOWED_PLATFORMS = ['android', 'windows', 'ios', 'web', 'multi'];
const generateTemporaryPassword = () => `${crypto.randomBytes(12).toString('base64url').slice(0, 10)}A7!`;

function pickProductPayload(body = {}, { partial = false } = {}) {
  const data = {};
  const stringFields = ['name', 'category', 'tagline', 'description', 'creator', 'initials', 'install', 'art', 'accent', 'badge'];
  for (const key of stringFields) {
    if (body[key] !== undefined) {
      if (typeof body[key] !== 'string') return { error: `Invalid value for ${key}` };
      data[key] = body[key].trim();
    }
  }
  const numberFields = [
    ['price', 0, 10_000_000],
    ['rating', 0, 5],
    ['reviews', 0, 10_000_000],
    ['salesCount', 0, 10_000_000],
  ];
  for (const [key, min, max] of numberFields) {
    if (body[key] !== undefined) {
      const value = Number(body[key]);
      if (!Number.isFinite(value) || value < min || value > max) return { error: `Invalid value for ${key}` };
      data[key] = value;
    }
  }
  if (body.features !== undefined) {
    if (!Array.isArray(body.features)) return { error: 'features must be an array' };
    data.features = body.features.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean).slice(0, 20);
  }
  if (body.app !== undefined) {
    if (typeof body.app !== 'object' || body.app === null || Array.isArray(body.app)) return { error: 'Invalid app configuration' };
    const appData = {};
    if (body.app.isApp !== undefined) appData.isApp = Boolean(body.app.isApp);
    if (body.app.platform !== undefined) {
      if (!ALLOWED_PLATFORMS.includes(body.app.platform)) return { error: 'Invalid app platform' };
      appData.platform = body.app.platform;
    }
    if (body.app.version !== undefined) {
      if (typeof body.app.version !== 'string') return { error: 'Invalid app version' };
      appData.version = body.app.version.trim().slice(0, 40);
    }
    if (body.app.downloadUrl !== undefined) {
      if (!isValidHttpUrl(body.app.downloadUrl)) return { error: 'downloadUrl must use http or https' };
      appData.downloadUrl = typeof body.app.downloadUrl === 'string' ? body.app.downloadUrl.trim() : '';
    }
    if (body.app.downloadEnabled !== undefined) appData.downloadEnabled = Boolean(body.app.downloadEnabled);
    if (body.app.trialDays !== undefined) {
      const trialDays = Number(body.app.trialDays);
      if (!Number.isInteger(trialDays) || trialDays < 1 || trialDays > 365) return { error: 'trialDays must be an integer between 1 and 365' };
      appData.trialDays = trialDays;
    }
    data.app = appData;
  }
  if (!partial && Object.keys(data).length === 0) return { error: 'Product fields are required' };
  return { data };
}

export const dashboard = async (_req, res, next) => { try { const [products, users, orders, paidOrders] = await Promise.all([Product.countDocuments(), User.countDocuments(), Order.countDocuments(), Order.find({ status: 'paid' }).select('total createdAt').lean()]); const revenue = paidOrders.reduce((sum, order) => sum + Number(order.total || 0), 0); const recentOrders = await Order.find().sort({ createdAt: -1 }).limit(8).lean(); res.json({ stats: { products, users, orders, paidOrders: paidOrders.length, revenue }, recentOrders }); } catch (err) { next(err); } };
export const listProducts = async (_req, res, next) => { try { res.json(await Product.find().sort({ createdAt: -1 }).lean()); } catch (err) { next(err); } };
export const createProduct = async (req, res, next) => {
  try {
    const { data, error } = pickProductPayload(req.body, { partial: false });
    if (error) return res.status(400).json({ error });
    res.status(201).json(await Product.create(data));
  } catch (err) {
    if (err?.name === 'ValidationError') return res.status(400).json({ error: Object.values(err.errors).map((item) => item.message).join(' ') });
    next(err);
  }
};
export const updateProduct = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid product ID' });
    const { data, error } = pickProductPayload(req.body, { partial: true });
    if (error) return res.status(400).json({ error });
    const product = await Product.findByIdAndUpdate(req.params.id, { $set: data }, { new: true, runValidators: true });
    if (!product) return res.status(404).json({ error: 'Product not found' });
    res.json(product);
  } catch (err) {
    if (err?.name === 'ValidationError') return res.status(400).json({ error: Object.values(err.errors).map((item) => item.message).join(' ') });
    next(err);
  }
};
export const deleteProduct = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid product ID' });
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    res.json({ message: 'Product deleted' });
  } catch (err) { next(err); }
};
export const listUsers = async (_req, res, next) => { try { res.json(await User.find().select('-passwordHash').sort({ createdAt: -1 }).lean()); } catch (err) { next(err); } };
export const updateUser = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid user ID' });
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });

    const actorIsSuperAdmin = req.user?.role === 'super_admin';
    const targetIsSuperAdmin = target.role === 'super_admin';
    const targetIsAdmin = target.role === 'admin' || targetIsSuperAdmin;

    const allowed = {};
    if (req.body?.name !== undefined) {
      if (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.trim().length > 120) {
        return res.status(400).json({ error: 'Invalid name' });
      }
      allowed.name = req.body.name.trim();
    }
    if (req.body?.email !== undefined) {
      if (typeof req.body.email !== 'string' || !EMAIL_RE.test(req.body.email.trim())) {
        return res.status(400).json({ error: 'Invalid email address' });
      }
      allowed.email = req.body.email.toLowerCase().trim();
    }
    if (req.body?.role !== undefined) {
      if (typeof req.body.role !== 'string' || !ALLOWED_ROLES.includes(req.body.role)) {
        return res.status(400).json({ error: 'Invalid role' });
      }
      allowed.role = req.body.role;
    }
    if (req.body?.isActive !== undefined) {
      if (typeof req.body.isActive !== 'boolean') return res.status(400).json({ error: 'Invalid isActive value' });
      allowed.isActive = req.body.isActive;
    }

    if (targetIsAdmin && !actorIsSuperAdmin) {
      return res.status(403).json({ error: 'Only a super admin can modify administrator accounts.' });
    }
    if (allowed.role !== undefined && allowed.role !== target.role && !actorIsSuperAdmin) {
      if (allowed.role === 'super_admin' || allowed.role === 'admin') {
        return res.status(403).json({ error: 'Only a super admin can grant administrator roles.' });
      }
    }

    const nextRole = allowed.role ?? target.role;
    const nextActive = allowed.isActive ?? target.isActive;
    const losingAdminAccess = targetIsAdmin && target.isActive && (nextRole === 'user' || !nextActive);
    if (losingAdminAccess) {
      const otherActiveAdmins = await User.countDocuments({
        _id: { $ne: target._id },
        role: { $in: ['admin', 'super_admin'] },
        isActive: { $ne: false },
      });
      if (otherActiveAdmins === 0) {
        return res.status(400).json({ error: 'Cannot remove or deactivate the last active administrator.' });
      }
    }

    const user = await User.findByIdAndUpdate(req.params.id, { $set: allowed }, { new: true, runValidators: true }).select('-passwordHash');
    res.json(user);
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ error: 'Email is already in use.' });
    next(err);
  }
};
export const resetUserPassword = async (req, res, next) => { try { if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid user ID' }); const user = await User.findById(req.params.id); if (!user) return res.status(404).json({ error: 'User not found' }); const targetIsAdmin = user.role !== 'user'; const actorIsSuperAdmin = req.user?.role === 'super_admin'; if (targetIsAdmin && !actorIsSuperAdmin) return res.status(403).json({ error: 'Only a super admin can reset an administrator password.' }); const temporaryPassword = generateTemporaryPassword(); user.passwordHash = await bcrypt.hash(temporaryPassword, SALT_ROUNDS); user.passwordChangedAt = new Date(); user.passwordVersion = (user.passwordVersion || 0) + 1; await user.save(); res.json({ message: 'Password reset successfully. Share this temporary password securely with the user.', temporaryPassword }); } catch (err) { next(err); } };
export const sales = async (_req, res, next) => { try { const orders = await Order.find().sort({ createdAt: -1 }).lean(); const paidOrders = orders.filter((order) => order.status === 'paid'); const pendingOrders = orders.filter((order) => order.status === 'pending'); const cancelledOrders = orders.filter((order) => order.status === 'cancelled'); const totalRevenue = paidOrders.reduce((sum, order) => sum + Number(order.total || 0), 0); const totalItems = paidOrders.reduce((sum, order) => sum + (order.items || []).reduce((s, item) => s + Number(item.quantity || 0), 0), 0); const pendingValue = pendingOrders.reduce((sum, order) => sum + Number(order.total || 0), 0); const cancelledValue = cancelledOrders.reduce((sum, order) => sum + Number(order.total || 0), 0); res.json({ totalRevenue, paidOrders: paidOrders.length, pendingOrders: pendingOrders.length, cancelledOrders: cancelledOrders.length, pendingValue, cancelledValue, totalItems, orders }); } catch (err) { next(err); } };
export const reports = async (req, res, next) => {
  try {
    const { from, to, granularity = 'daily' } = req.query;
    const end = to ? new Date(`${to}T23:59:59.999`) : new Date();
    const start = from ? new Date(`${from}T00:00:00`) : new Date(end);
    if (!from) start.setDate(start.getDate() - (granularity === 'monthly' ? 365 : 29));
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return res.status(400).json({ error: 'Invalid report date range.' });
    if (start > end) return res.status(400).json({ error: 'Report start date cannot be after the end date.' });

    // Revenue reports are based on when payment was completed, not when the order was created.
    // Older paid orders without paidAt fall back to createdAt so they remain reportable.
    const paidDateExpr = { $ifNull: ['$payment.paidAt', '$createdAt'] };
    const paidMatch = { status: 'paid', $expr: { $and: [{ $gte: [paidDateExpr, start] }, { $lte: [paidDateExpr, end] }] } };
    const statusMatch = { createdAt: { $gte: start, $lte: end } };
    const format = granularity === 'monthly' ? '%Y-%m' : '%Y-%m-%d';
    const [summaryRows, statusRows, topProducts, trend] = await Promise.all([
      Order.aggregate([{ $match: paidMatch }, { $group: { _id: null, revenue: { $sum: '$total' }, orders: { $sum: 1 }, items: { $sum: { $sum: '$items.quantity' } } } }]),
      Order.aggregate([{ $match: statusMatch }, { $group: { _id: '$status', count: { $sum: 1 }, value: { $sum: '$total' } } }]),
      Order.aggregate([{ $match: paidMatch }, { $unwind: '$items' }, { $group: { _id: '$items.productId', name: { $first: '$items.name' }, quantity: { $sum: '$items.quantity' }, revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } } } }, { $sort: { revenue: -1 } }, { $limit: 10 }]),
      Order.aggregate([{ $match: paidMatch }, { $group: { _id: { $dateToString: { format, date: paidDateExpr } }, orders: { $sum: 1 }, revenue: { $sum: '$total' }, items: { $sum: { $sum: '$items.quantity' } } } }, { $sort: { _id: 1 } }]),
    ]);
    const summary = summaryRows[0] || { revenue: 0, orders: 0, items: 0 };
    const statuses = { paid: { count: 0, value: 0 }, pending: { count: 0, value: 0 }, cancelled: { count: 0, value: 0 } };
    for (const row of statusRows) if (statuses[row._id]) statuses[row._id] = { count: row.count, value: row.value };
    res.json({ range: { from: start.toISOString(), to: end.toISOString() }, granularity: granularity === 'monthly' ? 'monthly' : 'daily', summary: { revenue: Number(summary.revenue || 0), orders: Number(summary.orders || 0), items: Number(summary.items || 0), averageOrderValue: summary.orders ? Number(summary.revenue || 0) / Number(summary.orders) : 0 }, statuses, topProducts, trend });
  } catch (err) { next(err); }
};
export const listOrders = async (_req, res, next) => { try { res.json(await Order.find().sort({ createdAt: -1 }).lean()); } catch (err) { next(err); } };
export const getOrder = async (req, res, next) => { try { if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid order ID' }); const order = await Order.findById(req.params.id).lean(); if (!order) return res.status(404).json({ error: 'Order not found' }); res.json(order); } catch (err) { next(err); } };
export const cancelOrder = async (req, res, next) => { try { if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid order ID' }); const order = await Order.findById(req.params.id); if (!order) return res.status(404).json({ error: 'Order not found' }); if (order.status !== 'pending') return res.status(400).json({ error: 'Only pending orders can be cancelled from Admin.' }); order.status = 'cancelled'; await order.save(); res.json(order); } catch (err) { next(err); } };

function serializeAdminLicense(license, now = new Date()) {
  let effectiveStatus = license.status;
  if (effectiveStatus === 'trial' && license.trial?.expiresAt && new Date(license.trial.expiresAt) <= now) {
    effectiveStatus = 'expired';
  }
  if (effectiveStatus === 'active' && license.expiresAt && new Date(license.expiresAt) <= now) {
    effectiveStatus = 'expired';
  }
  return {
    _id: license._id.toString(),
    status: effectiveStatus,
    storedStatus: license.status,
    user: license.userId && typeof license.userId === 'object'
      ? { _id: license.userId._id?.toString(), name: license.userId.name, email: license.userId.email }
      : { _id: license.userId?.toString?.() || '', name: 'Unknown', email: '' },
    product: license.productId && typeof license.productId === 'object'
      ? { _id: license.productId._id?.toString(), name: license.productId.name, category: license.productId.category, platform: license.productId.app?.platform || '' }
      : { _id: license.productId?.toString?.() || '', name: 'Unknown', category: '', platform: '' },
    trial: license.trial?.startedAt || license.trial?.expiresAt
      ? {
          startedAt: license.trial.startedAt || null,
          expiresAt: license.trial.expiresAt || null,
        }
      : null,
    activatedAt: license.activatedAt || null,
    expiresAt: license.expiresAt || null,
    deviceBound: Boolean(license.deviceId),
    deviceActivatedAt: license.deviceActivatedAt || null,
    lastTransferredAt: license.lastTransferredAt || null,
    lastValidatedAt: license.lastValidatedAt || null,
    razorpayPaymentId: license.razorpayPaymentId || null,
    createdAt: license.createdAt,
    updatedAt: license.updatedAt,
  };
}

export const listLicenses = async (_req, res, next) => {
  try {
    const licenses = await License.find()
      .populate('userId', 'name email')
      .populate('productId', 'name category app.platform')
      .sort({ updatedAt: -1 })
      .lean();
    const now = new Date();
    res.json(licenses.map((license) => serializeAdminLicense(license, now)));
  } catch (err) {
    next(err);
  }
};

export const updateLicense = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid license ID' });
    const { action, days } = req.body || {};
    if (typeof action !== 'string') return res.status(400).json({ error: 'action is required' });

    const license = await License.findById(req.params.id);
    if (!license) return res.status(404).json({ error: 'License not found' });

    const now = new Date();

    if (action === 'revoke') {
      license.status = 'revoked';
      license.deviceId = null;
      license.deviceSecretHash = null;
      license.machineFingerprintHash = null;
      license.deviceActivatedAt = null;
      license.activationCodeHash = null;
      license.activationCodeExpiresAt = null;
      license.activationCodeConsumedAt = null;
      license.activationCodeAttempts = 0;
    } else if (action === 'activate') {
      license.status = 'active';
      license.activatedAt = license.activatedAt || now;
      license.expiresAt = null;
    } else if (action === 'extend_trial') {
      const extendDays = days === undefined ? 7 : Number(days);
      if (!Number.isInteger(extendDays) || extendDays < 1 || extendDays > 90) {
        return res.status(400).json({ error: 'days must be an integer between 1 and 90' });
      }
      const currentExpiry = license.trial?.expiresAt ? new Date(license.trial.expiresAt) : null;
      const base = currentExpiry && currentExpiry > now ? currentExpiry : now;
      license.status = 'trial';
      license.trial = {
        startedAt: license.trial?.startedAt || now,
        expiresAt: new Date(base.getTime() + extendDays * 86400000),
      };
    } else if (action === 'reset_device') {
      license.deviceId = null;
      license.deviceSecretHash = null;
      license.machineFingerprintHash = null;
      license.deviceActivatedAt = null;
      license.lastTransferredAt = null;
      license.activationCodeHash = null;
      license.activationCodeExpiresAt = null;
      license.activationCodeConsumedAt = null;
      license.activationCodeAttempts = 0;
    } else {
      return res.status(400).json({ error: 'Invalid license action' });
    }

    license.lastValidatedAt = now;
    await license.save();

    const populated = await License.findById(license._id)
      .populate('userId', 'name email')
      .populate('productId', 'name category app.platform')
      .lean();
    res.json(serializeAdminLicense(populated, now));
  } catch (err) {
    next(err);
  }
};