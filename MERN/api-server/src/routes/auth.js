import { Router } from 'express';
import { register, login, me, logout } from '../controllers/authController.js';
import { authenticate } from '../middlewares/auth.js';
import { rateLimit } from '../middlewares/security.js';

const router = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, keyPrefix: 'auth' });

router.post('/register', authLimiter, register);
router.post('/login', authLimiter, login);
router.get('/me', authenticate, me);
router.post('/logout', logout);

export default router;
