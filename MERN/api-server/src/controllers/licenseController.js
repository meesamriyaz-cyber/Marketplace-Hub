import crypto from 'crypto';
import { Product } from '../models/Product.js';
import { License } from '../models/License.js';
import { isValidObjectId, safeEqualHex } from '../middlewares/security.js';

const DEFAULT_TRIAL_DAYS = 7;
const ACTIVATION_CODE_TTL_MS = 10 * 60 * 1000;
const DEVICE_TRANSFER_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_ACTIVATION_CODE_ATTEMPTS = 5;
const DEVICE_LOCKOUT_MS = 15 * 60 * 1000;
const exchangeFailureMap = new Map();

function getLockKey(productId, deviceId) {
  return `${productId}:${deviceId}`;
}

function isDeviceLocked(key, nowMs = Date.now()) {
  const entry = exchangeFailureMap.get(key);
  if (!entry) return false;
  if (entry.resetAt <= nowMs) {
    exchangeFailureMap.delete(key);
    return false;
  }
  return entry.count >= MAX_ACTIVATION_CODE_ATTEMPTS;
}

function recordDeviceFailure(key, nowMs = Date.now()) {
  const existing = exchangeFailureMap.get(key);
  if (!existing || existing.resetAt <= nowMs) {
    exchangeFailureMap.set(key, { count: 1, resetAt: nowMs + DEVICE_LOCKOUT_MS });
    return;
  }
  existing.count += 1;
}

async function getApp(req) {
  const productId = req.body?.productId || req.query?.productId;
  if (!isValidObjectId(productId)) return { error: 'Valid productId is required' };
  const product = await Product.findById(productId);
  if (!product || !product.app?.isApp) return { error: 'Application not found' };
  return { product };
}

function serializeLicense(license, now = new Date()) {
  if (!license) return { status: 'none', serverTime: now.toISOString(), deviceBound: false, trial: null, license: null };
  let status = license.status;
  if (status === 'trial' && license.trial?.expiresAt && license.trial.expiresAt <= now) status = 'expired';
  if (status === 'active' && license.expiresAt && license.expiresAt <= now) status = 'expired';
  const trialExpiresAt = license.trial?.expiresAt || null;
  return {
    status,
    serverTime: now.toISOString(),
    productId: license.productId.toString(),
    deviceBound: Boolean(license.deviceId),
    trial: license.trial?.startedAt && trialExpiresAt ? {
      startedAt: license.trial.startedAt.toISOString(),
      expiresAt: trialExpiresAt.toISOString(),
      daysRemaining: Math.max(0, Math.ceil((trialExpiresAt.getTime() - now.getTime()) / 86400000)),
    } : null,
    license: status === 'active' ? {
      status: 'active', activatedAt: license.activatedAt || null, expiresAt: license.expiresAt || null,
      purchaseId: license.purchaseId || null,
      razorpayOrderId: license.razorpayOrderId || null,
      razorpayPaymentId: license.razorpayPaymentId || null,
    } : null,
  };
}

const hashSecret = (value) => crypto.createHash('sha256').update(value).digest('hex');
const normalizeCode = (value) => String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

export const getLicenseStatus = async (req, res, next) => {
  try {
    const { product, error } = await getApp(req);
    if (error) return res.status(400).json({ error });
    const license = await License.findOne({ userId: req.user._id, productId: product._id });
    const now = new Date();
    if (license) {
      if (license.status === 'trial' && license.trial?.expiresAt <= now) license.status = 'expired';
      if (license.status === 'active' && license.expiresAt && license.expiresAt <= now) license.status = 'expired';
      license.lastValidatedAt = now;
      await license.save();
    }
    return res.json(serializeLicense(license, now));
  } catch (err) { next(err); }
};

export const activateTrial = async (req, res, next) => {
  try {
    const { product, error } = await getApp(req);
    if (error) return res.status(400).json({ error });
    const existing = await License.findOne({ userId: req.user._id, productId: product._id });
    if (existing) return res.json(serializeLicense(existing));
    const now = new Date();
    const trialDays = Number(product.app?.trialDays) || DEFAULT_TRIAL_DAYS;
    const license = await License.create({ userId: req.user._id, productId: product._id, status: 'trial', trial: { startedAt: now, expiresAt: new Date(now.getTime() + trialDays * 86400000) }, lastValidatedAt: now });
    return res.status(201).json(serializeLicense(license, now));
  } catch (err) { next(err); }
};

export const createActivationCode = async (req, res, next) => {
  try {
    const { product, error } = await getApp(req);
    if (error) return res.status(400).json({ error });

    let license = await License.findOne({ userId: req.user._id, productId: product._id });
    if (!license) {
      const now = new Date();
      const trialDays = Number(product.app?.trialDays) || DEFAULT_TRIAL_DAYS;
      license = await License.create({ userId: req.user._id, productId: product._id, status: 'trial', trial: { startedAt: now, expiresAt: new Date(now.getTime() + trialDays * 86400000) }, lastValidatedAt: now });
    }

    const now = new Date();
    if (license.status === 'trial' && license.trial?.expiresAt && license.trial.expiresAt <= now) license.status = 'expired';
    if (license.status === 'active' && license.expiresAt && license.expiresAt <= now) license.status = 'expired';
    if (!['trial', 'active'].includes(license.status)) return res.status(403).json({ error: 'License is not eligible for activation' });

    const code = crypto.randomBytes(5).toString('hex').toUpperCase();
    license.activationCodeHash = hashSecret(code);
    license.activationCodeExpiresAt = new Date(now.getTime() + ACTIVATION_CODE_TTL_MS);
    license.activationCodeConsumedAt = null;
    license.activationCodeAttempts = 0;
    await license.save();

    return res.json({
      productId: product._id.toString(),
      status: license.status,
      code,
      expiresAt: license.activationCodeExpiresAt.toISOString(),
    });
  } catch (err) { next(err); }
};

export const exchangeActivationCode = async (req, res, next) => {
  try {
    const productId = req.body?.productId;
    if (!isValidObjectId(productId)) {
      return res.status(400).json({ error: 'Valid productId is required' });
    }
    const rawCode = typeof req.body?.code === 'string' ? req.body.code : '';
    const code = normalizeCode(rawCode);
    const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
    const machineFingerprint = typeof req.body?.machineFingerprint === 'string'
      ? req.body.machineFingerprint.trim()
      : '';

    if (!code || !deviceId || !machineFingerprint) {
      return res.status(400).json({
        error: 'productId, code, deviceId and machineFingerprint are required'
      });
    }

    if (
      code.length !== 10 ||
      deviceId.length < 8 ||
      deviceId.length > 200 ||
      machineFingerprint.length < 32 ||
      machineFingerprint.length > 200
    ) {
      return res.status(400).json({
        error: 'Invalid activation request'
      });
    }

    const product = await Product.findById(productId).lean();

    if (!product || !product.app?.isApp) {
      return res.status(404).json({
        error: 'Application not found'
      });
    }

    const lockKey = getLockKey(productId, deviceId);
    if (isDeviceLocked(lockKey)) {
      return res.status(429).json({
        error: 'Too many failed activation attempts for this device. Please wait 15 minutes.'
      });
    }

    const license = await License.findOne({
      productId,
      activationCodeHash: hashSecret(code)
    });

    if (!license) {
      recordDeviceFailure(lockKey);
      return res.status(401).json({
        error: 'Invalid activation code'
      });
    }

    const now = new Date();

    if ((license.activationCodeAttempts || 0) >= MAX_ACTIVATION_CODE_ATTEMPTS) {
      license.activationCodeHash = null;
      license.activationCodeExpiresAt = null;
      await license.save();
      return res.status(429).json({
        error: 'Activation code locked due to too many failed attempts. Please generate a new code.'
      });
    }

    if (
      license.activationCodeConsumedAt ||
      !license.activationCodeExpiresAt ||
      license.activationCodeExpiresAt <= now
    ) {
      license.activationCodeAttempts = (license.activationCodeAttempts || 0) + 1;
      await license.save();
      recordDeviceFailure(lockKey);
      return res.status(401).json({
        error: 'Activation code expired or already used'
      });
    }

    if (!['trial', 'active'].includes(license.status)) {
      return res.status(403).json({
        error: 'License is not active'
      });
    }

    if (
      license.deviceId &&
      license.deviceId !== deviceId
    ) {
      license.activationCodeAttempts = (license.activationCodeAttempts || 0) + 1;
      await license.save();
      recordDeviceFailure(lockKey);
      return res.status(409).json({
        error: 'License is already activated on another device'
      });
    }

    exchangeFailureMap.delete(lockKey);

    const deviceSecret = crypto.randomBytes(32).toString('hex');

    license.deviceId = deviceId;

    license.deviceSecretHash = hashSecret(deviceSecret);

    // NEW: Bind license to this Windows installation.
    license.machineFingerprintHash = hashSecret(machineFingerprint);

    license.deviceActivatedAt = now;

    license.activationCodeConsumedAt = now;

    license.activationCodeHash = null;

    license.activationCodeExpiresAt = null;

    license.activationCodeAttempts = 0;

    license.lastValidatedAt = now;

    await license.save();

    return res.json({
      productId: product._id.toString(),

      status: license.status,

      serverTime: now.toISOString(),

      deviceSecret,

      trial: license.status === 'trial'
        ? {
            startedAt:
              license.trial?.startedAt || null,

            expiresAt:
              license.trial?.expiresAt || null,
          }
        : null,

      license: license.status === 'active'
        ? {
            expiresAt:
              license.expiresAt || null,

            activatedAt:
              license.activatedAt || null,
          }
        : null,
    });

  } catch (err) {
    next(err);
  }
};

export const getDeviceLicenseStatus = async (req, res, next) => {
  try {
    const productId = req.body?.productId;
    if (!isValidObjectId(productId)) {
      return res.status(400).json({ error: 'Valid productId is required' });
    }

    const deviceId = typeof req.body?.deviceId === 'string'
      ? req.body.deviceId.trim()
      : '';

    const deviceSecret = typeof req.body?.deviceSecret === 'string'
      ? req.body.deviceSecret
      : '';

    const machineFingerprint = typeof req.body?.machineFingerprint === 'string'
      ? req.body.machineFingerprint.trim()
      : '';

    if (
      !deviceId ||
      !deviceSecret ||
      !machineFingerprint
    ) {
      return res.status(400).json({
        error:
          'productId, deviceId, deviceSecret and machineFingerprint are required'
      });
    }

    if (
      deviceId.length < 8 ||
      deviceId.length > 200 ||
      machineFingerprint.length < 32 ||
      machineFingerprint.length > 200
    ) {
      return res.status(400).json({
        error: 'Invalid device validation request'
      });
    }

    const license = await License.findOne({
      productId,
      deviceId
    });

    if (
      !license ||
      !license.deviceSecretHash ||
      !safeEqualHex(
        hashSecret(deviceSecret),
        license.deviceSecretHash
      )
    ) {
      return res.status(401).json({
        error: 'Invalid device credentials'
      });
    }

    const now = new Date();

    const incomingFingerprintHash =
      hashSecret(machineFingerprint);

    /*
     * Existing installations:
     *
     * Old licenses have no machine binding yet.
     * After successful device credential validation,
     * bind the current machine fingerprint.
     */
    if (!license.machineFingerprintHash) {

      license.machineFingerprintHash =
        incomingFingerprintHash;

    } else if (
      !safeEqualHex(
        incomingFingerprintHash,
        license.machineFingerprintHash
      )
    ) {

      return res.status(423).json({
        error: 'License is bound to another computer',
        reason: 'machine_fingerprint_mismatch'
      });
    }

    /*
     * Expiry checks
     */

    if (
      license.status === 'trial' &&
      license.trial?.expiresAt &&
      license.trial.expiresAt <= now
    ) {
      license.status = 'expired';
    }

    if (
      license.status === 'active' &&
      license.expiresAt &&
      license.expiresAt <= now
    ) {
      license.status = 'expired';
    }

    license.lastValidatedAt = now;

    await license.save();

    return res.json(
      serializeLicense(license, now)
    );

  } catch (err) {
    next(err);
  }
};

export const transferDevice = async (req, res, next) => {
  try {
    const { product, error } = await getApp(req);
    if (error) return res.status(400).json({ error });
    const license = await License.findOne({ userId: req.user._id, productId: product._id });
    if (!license) return res.status(404).json({ error: 'No license exists for this application' });
    const now = new Date();
    if (license.status === 'trial' && license.trial?.expiresAt && license.trial.expiresAt <= now) license.status = 'expired';
    if (license.status === 'active' && license.expiresAt && license.expiresAt <= now) license.status = 'expired';
    if (!['trial', 'active'].includes(license.status)) return res.status(403).json({ error: 'License is not eligible for device transfer' });
    if (!license.deviceId) return res.status(400).json({ error: 'No active device to transfer' });
    if (license.lastTransferredAt && now.getTime() - new Date(license.lastTransferredAt).getTime() < DEVICE_TRANSFER_COOLDOWN_MS) {
      return res.status(429).json({ error: 'License was recently transferred. Please wait 24 hours before transferring again.' });
    }

    license.deviceId = null;
    license.deviceSecretHash = null;
    license.machineFingerprintHash = null;
    license.deviceActivatedAt = null;
    license.activationCodeHash = null;
    license.activationCodeExpiresAt = null;
    license.activationCodeConsumedAt = null;
    license.lastTransferredAt = now;
    license.lastValidatedAt = now;
    license.markModified('deviceId');
    license.markModified('machineFingerprintHash');
    await license.save();

    return res.json({ productId: product._id.toString(), status: license.status, deviceBound: false, transferredAt: now.toISOString(), readyForActivation: true });
  } catch (err) { next(err); }
};

export const expireTrialForDevelopment = async (req, res, next) => {
  try {
    if (process.env.NODE_ENV === 'production') return res.status(404).json({ error: 'Not found' });
    const { product, error } = await getApp(req);
    if (error) return res.status(400).json({ error });
    const license = await License.findOne({ userId: req.user._id, productId: product._id });
    if (!license) return res.status(400).json({ error: 'No license exists for this application' });
    if (license.status === 'active') return res.status(400).json({ error: 'Cannot expire an active paid license' });
    const now = new Date();
    license.status = 'expired';
    license.trial.expiresAt = new Date(now.getTime() - 1000);
    await license.save();
    return res.json(serializeLicense(license, now));
  } catch (err) { next(err); }
};
