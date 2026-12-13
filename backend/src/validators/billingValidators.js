import { z } from 'zod';

const mongoId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID');
const razorpayOrderId = z.string().regex(/^order_[a-zA-Z0-9]+$/, 'Invalid Razorpay order ID');
const razorpayPaymentId = z.string().regex(/^pay_[a-zA-Z0-9]+$/, 'Invalid Razorpay payment ID');

export const walletTopUpOrderSchema = z.object({
  amount: z.number().min(1).max(100000).refine(
    (amount) => Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-8,
    'Amount can have no more than two decimal places'
  ),
}).strict();

export const walletTopUpVerificationSchema = z.object({
  paymentId: mongoId,
  orderId: razorpayOrderId,
  razorpayPaymentId,
  signature: z.string().regex(/^[a-f\d]{64}$/i, 'Invalid Razorpay signature'),
}).strict();
