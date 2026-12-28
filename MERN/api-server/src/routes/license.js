import { Router } from 'express';
import { authenticate } from '../middlewares/auth.js';
import { rateLimit } from '../middlewares/security.js';
import { activateTrial, createActivationCode, exchangeActivationCode, expireTrialForDevelopment, getDeviceLicenseStatus, getLicenseStatus, transferDevice } from '../controllers/licenseController.js';

const router = Router();
const codeExchangeLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 15, keyPrefix: 'license-exchange' });
const deviceStatusLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, keyPrefix: 'license-device' });
const codeGenLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, keyPrefix: 'license-codegen' });

router.get('/status', authenticate, getLicenseStatus);
router.post('/activate-trial', authenticate, codeGenLimiter, activateTrial);
router.post('/activation-code', authenticate, codeGenLimiter, createActivationCode);
router.post('/exchange-code', codeExchangeLimiter, exchangeActivationCode);
router.post('/transfer-device', authenticate, codeGenLimiter, transferDevice);
router.post('/device-status', deviceStatusLimiter, getDeviceLicenseStatus);
router.post('/dev/expire-trial', authenticate, expireTrialForDevelopment);
export default router;