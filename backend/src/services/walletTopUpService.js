import crypto from 'crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Payment, Transaction, Wallet } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { emitTransactionUpdate } from './socketService.js';
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from './razorpayService.js';

function paymentMethodFor(gatewayMethod) {
  switch (gatewayMethod) {
    case 'upi':
      return 'UPI';
    case 'card':
    case 'emi':
      return 'Card';
    case 'netbanking':
      return 'NetBanking';
    case 'wallet':
      return 'Wallet';
    default:
      return 'Other';
  }
}

function assertCapturedPayment(payment, gatewayPayment) {
  if (gatewayPayment.order_id !== payment.gatewayOrderId) {
    throw new ApiError(400, 'Razorpay payment does not match this wallet top-up order.');
  }
  if (
    gatewayPayment.amount !== Math.round(payment.amount * 100) ||
    gatewayPayment.currency !== payment.currency
  ) {
    throw new ApiError(400, 'Razorpay payment amount or currency does not match the order.');
  }
  if (gatewayPayment.status !== 'captured') {
    throw new ApiError(409, 'Payment has not been captured yet.');
  }
}

export async function createWalletTopUpOrder({ wallet, amount, user }) {
  const amountPaise = Math.round(amount * 100);
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) {
    throw new ApiError(400, 'Top-up amount must be at least ₹1.00.');
  }
  if (wallet.currency !== 'INR') {
    throw new ApiError(400, 'Razorpay checkout is currently enabled for INR wallets only.');
  }

  const order = await createRazorpayOrder({
    amount: amountPaise,
    currency: wallet.currency,
    receipt: `WLT-${wallet._id.toString().slice(-8)}-${Date.now().toString(36)}`,
    notes: {
      walletId: wallet._id.toString(),
      organizationId: wallet.organizationId.toString(),
    },
  });
  if (!order.id || order.amount !== amountPaise || order.currency !== wallet.currency) {
    throw new ApiError(502, 'Razorpay returned an order that does not match the requested amount.');
  }

  const payment = await Payment.create({
    organizationId: wallet.organizationId,
    driverId: wallet.driverId,
    fleetId: wallet.fleetId,
    walletId: wallet._id,
    amount: amountPaise / 100,
    currency: wallet.currency,
    method: 'Other',
    gateway: 'Razorpay',
    gatewayOrderId: order.id,
    status: 'Pending',
  });

  return {
    paymentId: payment._id,
    orderId: order.id,
    keyId: env.razorpayKeyId,
    amount: String(order.amount),
    currency: order.currency,
    name: 'VoltCharge',
    description: 'Prepaid wallet top-up',
    prefill: {
      name: user.name || '',
      email: user.email || '',
      contact: user.phone || '',
    },
  };
}

async function applyCapturedWalletPayment(paymentId, organizationId, gatewayPayment) {
  const initialPayment = await Payment.findOne({
    _id: paymentId,
    organizationId,
    gateway: 'Razorpay',
    walletId: { $ne: null },
  });
  if (!initialPayment) throw new ApiError(404, 'Wallet payment order not found.');
  assertCapturedPayment(initialPayment, gatewayPayment);

  const session = await mongoose.startSession();
  let transactionToEmit = null;
  let result;
  const transactionRef = `TOP-${crypto.randomBytes(12).toString('hex').toUpperCase()}`;

  try {
    await session.withTransaction(async () => {
      transactionToEmit = null;
      result = undefined;
      const payment = await Payment.findOne({
        _id: paymentId,
        organizationId,
        gateway: 'Razorpay',
      }).session(session);
      if (!payment) throw new ApiError(404, 'Wallet payment order not found.');

      const wallet = await Wallet.findOne({
        _id: payment.walletId,
        organizationId,
      }).session(session);
      if (!wallet) throw new ApiError(404, 'Wallet not found for this payment.');
      if (payment.walletCreditedAt) {
        result = { payment, wallet, alreadyCredited: true };
        return;
      }
      if (wallet.status !== 'Active') {
        throw new ApiError(409, 'This wallet is frozen and cannot receive funds.');
      }

      assertCapturedPayment(payment, gatewayPayment);
      const method = paymentMethodFor(gatewayPayment.method);
      wallet.balance = Math.round((wallet.balance + payment.amount) * 100) / 100;
      await wallet.save({ session });

      payment.status = 'Captured';
      payment.gatewayPaymentId = gatewayPayment.id;
      payment.gatewayMethod = gatewayPayment.method || 'unknown';
      payment.method = method;
      payment.failureReason = undefined;
      payment.walletCreditedAt = new Date();
      await payment.save({ session });

      const [transaction] = await Transaction.create(
        [
          {
            organizationId,
            transactionRef,
            type: 'WalletTopUp',
            direction: 'Credit',
            driverId: wallet.driverId,
            fleetId: wallet.fleetId,
            paymentId: payment._id,
            amount: payment.amount,
            currency: payment.currency,
            paymentMethod: method,
            status: 'Completed',
            description: `Wallet top-up via Razorpay (${payment.gatewayMethod})`,
            processedAt: new Date(),
          },
        ],
        { session }
      );
      transactionToEmit = transaction;
      result = { payment, wallet, transaction, alreadyCredited: false };
    });
  } finally {
    await session.endSession();
  }

  if (transactionToEmit) emitTransactionUpdate(organizationId, transactionToEmit);
  return result;
}

export async function verifyWalletTopUp({
  organizationId,
  walletId,
  paymentId,
  orderId,
  razorpayPaymentId,
  signature,
}) {
  const payment = await Payment.findOne({
    _id: paymentId,
    organizationId,
    walletId,
    gateway: 'Razorpay',
  });
  if (!payment) throw new ApiError(404, 'Wallet payment order not found.');
  if (payment.gatewayOrderId !== orderId) {
    throw new ApiError(400, 'Razorpay order does not match this wallet top-up.');
  }
  if (payment.walletCreditedAt) {
    const wallet = await Wallet.findOne({ _id: walletId, organizationId });
    return { payment, wallet, alreadyCredited: true };
  }
  if (!verifyRazorpayCheckoutSignature(orderId, razorpayPaymentId, signature)) {
    throw new ApiError(400, 'Razorpay payment signature is invalid.');
  }

  const gatewayPayment = await fetchRazorpayPayment(razorpayPaymentId);
  if (gatewayPayment.order_id !== orderId) {
    throw new ApiError(400, 'Razorpay payment does not belong to this order.');
  }

  if (gatewayPayment.status === 'captured') {
    return applyCapturedWalletPayment(payment._id, organizationId, gatewayPayment);
  }

  if (gatewayPayment.status === 'authorized') {
    payment.status = 'Authorized';
    payment.gatewayPaymentId = gatewayPayment.id;
    payment.gatewayMethod = gatewayPayment.method || 'unknown';
    payment.method = paymentMethodFor(gatewayPayment.method);
    await payment.save();
  } else if (gatewayPayment.status === 'failed') {
    payment.status = 'Failed';
    payment.gatewayPaymentId = gatewayPayment.id;
    payment.gatewayMethod = gatewayPayment.method || 'unknown';
    payment.failureReason = gatewayPayment.error_description || 'Payment failed.';
    await payment.save();
  }
  return { payment, wallet: null, alreadyCredited: false };
}

export async function getWalletTopUpStatus({ organizationId, walletId, paymentId }) {
  const payment = await Payment.findOne({
    _id: paymentId,
    organizationId,
    walletId,
    gateway: 'Razorpay',
  }).lean();
  if (!payment) throw new ApiError(404, 'Wallet payment order not found.');

  const wallet = payment.walletCreditedAt
    ? await Wallet.findOne({ _id: walletId, organizationId }).select('balance currency').lean()
    : null;
  return { paymentId: payment._id, status: payment.status, wallet };
}

export async function handleRazorpayWebhook(rawBody, signature) {
  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    throw new ApiError(400, 'Razorpay webhook signature is invalid.');
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new ApiError(400, 'Razorpay webhook payload is invalid.');
  }

  const gatewayPayment = event.payload?.payment?.entity;
  if (!gatewayPayment?.order_id || !['payment.captured', 'payment.failed', 'payment.authorized'].includes(event.event)) {
    return { received: true, processed: false };
  }

  const payment = await Payment.findOne({
    gateway: 'Razorpay',
    gatewayOrderId: gatewayPayment.order_id,
  });
  if (!payment) {
    console.warn(`Received Razorpay ${event.event} event for an unknown order.`);
    return { received: true, processed: false };
  }

  if (event.event === 'payment.captured') {
    await applyCapturedWalletPayment(payment._id, payment.organizationId, gatewayPayment);
  } else if (event.event === 'payment.authorized' && !payment.walletCreditedAt) {
    payment.status = 'Authorized';
    payment.gatewayPaymentId = gatewayPayment.id;
    payment.gatewayMethod = gatewayPayment.method || 'unknown';
    payment.method = paymentMethodFor(gatewayPayment.method);
    await payment.save();
  } else if (event.event === 'payment.failed' && !payment.walletCreditedAt) {
    payment.status = 'Failed';
    payment.gatewayPaymentId = gatewayPayment.id;
    payment.gatewayMethod = gatewayPayment.method || 'unknown';
    payment.failureReason = gatewayPayment.error_description || 'Payment failed.';
    await payment.save();
  }

  return { received: true, processed: true };
}
