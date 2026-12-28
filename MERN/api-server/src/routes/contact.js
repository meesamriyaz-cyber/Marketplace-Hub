import { Router } from 'express';
import { createContactRequest, listContactRequests } from '../controllers/contactController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';
import { rateLimit } from '../middlewares/security.js';

const router = Router();
const contactLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: 'contact' });

router.post('/contact', contactLimiter, createContactRequest);
router.get('/contact', authenticate, requireAdmin, listContactRequests);

export default router;
