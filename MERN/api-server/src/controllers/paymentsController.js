import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { License } from '../models/License.js';
import { isValidObjectId, safeEqualHex } from '../middlewares/security.js';
import { logger } from '../lib/logger.js';

const CURRENCY = process.env.RAZORPAY_CURRENCY || 'INR';

function getClient() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret || keyId.startsWith('rzp_test_replace') || keySecret === 'replace-with-razorpay-key-secret') return null;
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
}

export const createRazorpayOrder = async (req, res, next) => {
  try {
    const { orderId } = req.body || {};
    if (!isValidObjectId(orderId)) return res.status(400).json({ error: 'Valid orderId is required' });
    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.userId.toString() !== req.user._id.toString()) return res.status(403).json({ error: 'Forbidden' });
    if (order.status === 'paid') return res.status(400).json({ error: 'Order is already paid' });
    if (order.status === 'cancelled') return res.status(400).json({ error: 'Order is cancelled' });

    const expectedAmount = Math.round(Number(order.total) * 100);
    if (!Number.isFinite(expectedAmount) || expectedAmount <= 0) {
      return res.status(400).json({ error: 'Order total must be greater than zero' });
    }
    const orderCurrency = (order.currency || CURRENCY).toUpperCase();

    const client = getClient();
    if (!client) return res.status(503).json({ error: 'Razorpay is not configured yet', configured: false });

    let razorpayOrder = null;
    if (order.payment?.provider === 'razorpay' && order.payment?.razorpayOrderId) {
      try {
        const existing = await client.orders.fetch(order.payment.razorpayOrderId);
        if (
          existing &&
          existing.status !== 'paid' &&
          Number(existing.amount) === expectedAmount &&
          String(existing.currency || '').toUpperCase() === orderCurrency
        ) {
          razorpayOrder = existing;
        }
      } catch (fetchErr) {
        logger.warn({ err: fetchErr?.message, orderId: order._id.toString() }, 'Could not reuse existing Razorpay order; creating a new one');
      }
    }

    if (!razorpayOrder) {
      try {
        razorpayOrder = await client.orders.create({
          amount: expectedAmount,
          currency: orderCurrency,
          receipt: order._id.toString(),
          notes: { internalOrderId: order._id.toString(), customerEmail: order.customerEmail },
        });
      } catch (gatewayErr) {
        logger.error({ err: gatewayErr?.message, orderId: order._id.toString() }, 'Razorpay order creation failed');
        return res.status(502).json({ error: 'Payment gateway is temporarily unavailable. Please try again.' });
      }
      order.payment = { ...order.payment, provider: 'razorpay', razorpayOrderId: razorpayOrder.id };
      await order.save();
    }

    return res.json({
      configured: true,
      keyId: process.env.RAZORPAY_KEY_ID,
      razorpayOrderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      orderId: order._id.toString(),
      customerEmail: order.customerEmail,
    });
  } catch (err) {
    next(err);
  }
};

async function fulfillOrderPayment({ orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  const paidAt = new Date();
  const updatedOrder = await Order.findOneAndUpdate(
    { _id: orderId, status: 'pending' },
    {
      $set: {
        status: 'paid',
        payment: {
          provider: 'razorpay',
          razorpayOrderId,
          razorpayPaymentId,
          ...(razorpaySignature ? { razorpaySignature } : {}),
          paidAt,
        },
      },
    },
    { new: true }
  );

  if (!updatedOrder) {
    return null;
  }

  await Promise.all((updatedOrder.items || []).map(async (item) => {
    await Product.findByIdAndUpdate(item.productId, { $inc: { salesCount: item.quantity || 1 } });
    const product = await Product.findById(item.productId).select('app').lean();
    if (!product?.app?.isApp) return;
    await License.findOneAndUpdate(
      { userId: updatedOrder.userId, productId: item.productId },
      { $set: { status: 'active', activatedAt: paidAt, expiresAt: null, purchaseId: updatedOrder._id, razorpayOrderId, razorpayPaymentId, lastValidatedAt: paidAt } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }));

  return updatedOrder;
}

export const verifyRazorpayPayment = async (req, res, next) => {
  try {
    const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    if (
      !isValidObjectId(orderId) ||
      typeof razorpay_order_id !== 'string' ||
      typeof razorpay_payment_id !== 'string' ||
      typeof razorpay_signature !== 'string' ||
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      return res.status(400).json({ error: 'Missing payment verification fields' });
    }
    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.userId.toString() !== req.user._id.toString()) return res.status(403).json({ error: 'Forbidden' });
    if (order.status === 'paid') return res.json({ message: 'Payment already verified', status: order.status });
    if (order.status === 'cancelled') return res.status(400).json({ error: 'Order is cancelled and cannot be verified' });
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) return res.status(503).json({ error: 'Razorpay is not configured yet' });
    if (order.payment?.razorpayOrderId && order.payment.razorpayOrderId !== razorpay_order_id) {
      return res.status(400).json({ error: 'Razorpay order mismatch' });
    }
    const expectedSignature = crypto.createHmac('sha256', keySecret).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex');
    if (!safeEqualHex(expectedSignature, razorpay_signature)) return res.status(400).json({ error: 'Payment verification failed' });

    const updatedOrder = await fulfillOrderPayment({
      orderId: order._id,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    if (!updatedOrder) {
      const latest = await Order.findById(order._id).select('status').lean();
      if (latest?.status === 'paid') {
        return res.json({ message: 'Payment already verified', status: 'paid' });
      }
      return res.status(409).json({ error: 'Order is no longer pending and cannot be completed' });
    }

    return res.json({ message: 'Payment verified and application license activated', status: updatedOrder.status, licenseActivated: true });
  } catch (err) {
    next(err);
  }
};

export const razorpayWebhook = async (req, res, next) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) return res.status(503).json({ error: 'Webhook is not configured' });

    const signature = req.get('x-razorpay-signature');
    if (typeof signature !== 'string' || !signature || !req.rawBody) {
      return res.status(400).json({ error: 'Missing webhook signature' });
    }

    const expected = crypto.createHmac('sha256', webhookSecret).update(req.rawBody).digest('hex');
    if (!safeEqualHex(expected, signature)) {
      return res.status(400).json({ error: 'Invalid webhook signature' });
    }

    const event = req.body?.event;
    if (event !== 'payment.captured' && event !== 'order.paid') {
      return res.json({ received: true, ignored: true });
    }

    const paymentEntity = req.body?.payload?.payment?.entity;
    const orderEntity = req.body?.payload?.order?.entity;

    if (event === 'payment.captured' && paymentEntity?.status && paymentEntity.status !== 'captured') {
      return res.json({ received: true, ignored: true });
    }

    const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
    const razorpayPaymentId = paymentEntity?.id || '';
    const internalOrderId = paymentEntity?.notes?.internalOrderId || orderEntity?.notes?.internalOrderId;

    let order = null;
    if (typeof razorpayOrderId === 'string' && razorpayOrderId) {
      order = await Order.findOne({ 'payment.razorpayOrderId': razorpayOrderId });
    }
    if (!order && isValidObjectId(internalOrderId)) {
      order = await Order.findById(internalOrderId);
    }
    if (!order) {
      return res.json({ received: true, matched: false });
    }
    if (order.payment?.razorpayOrderId && razorpayOrderId && order.payment.razorpayOrderId !== razorpayOrderId) {
      return res.status(400).json({ error: 'Razorpay order mismatch' });
    }

    const expectedAmount = Math.round(Number(order.total) * 100);
    const webhookAmount = paymentEntity?.amount ?? orderEntity?.amount_paid ?? orderEntity?.amount;
    if (webhookAmount !== undefined && Number(webhookAmount) !== expectedAmount) {
      logger.warn({ orderId: order._id.toString(), expectedAmount, webhookAmount }, 'Webhook amount mismatch rejected');
      return res.status(400).json({ error: 'Payment amount mismatch' });
    }

    const expectedCurrency = (order.currency || CURRENCY).toUpperCase();
    const webhookCurrency = paymentEntity?.currency || orderEntity?.currency;
    if (webhookCurrency && String(webhookCurrency).toUpperCase() !== expectedCurrency) {
      logger.warn({ orderId: order._id.toString(), expectedCurrency, webhookCurrency }, 'Webhook currency mismatch rejected');
      return res.status(400).json({ error: 'Payment currency mismatch' });
    }

    if (order.status !== 'pending') {
      return res.json({ received: true, skipped: order.status });
    }

    const updated = await fulfillOrderPayment({
      orderId: order._id,
      razorpayOrderId: razorpayOrderId || order.payment?.razorpayOrderId || '',
      razorpayPaymentId,
      razorpaySignature: signature,
    });

    return res.json({ received: true, processed: Boolean(updated) });
  } catch (err) {
    next(err);
  }
};
