import { Router } from 'express';
import { createRazorpayOrder, verifyRazorpayPayment, razorpayWebhook } from '../controllers/paymentsController.js';
import { authenticate } from '../middlewares/auth.js';

const router = Router();

router.post('/payments/create-order', authenticate, createRazorpayOrder);
router.post('/payments/verify', authenticate, verifyRazorpayPayment);
router.post('/payments/webhook', razorpayWebhook);

export default router;
