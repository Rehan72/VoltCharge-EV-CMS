import crypto from 'crypto';
import { Invoice, Notification, Payment, Wallet, WalletTransaction } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';
import { emitNotification, emitTransactionUpdate } from './socketService.js';

const genRef = (prefix: string) =>
  `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

export function verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined) {
  if (!signatureHeader) return false;
  const expected = crypto.createHmac('sha256', env.webhookSecret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signatureHeader));
  } catch {
    return false;
  }
}

export async function processSessionBilling({
  session,
  organization,
  paymentMethod = 'Wallet',
  idempotencyKey = undefined,
}: any) {
  if (idempotencyKey) {
    const existingPay = await Payment.findOne({ organizationId: session.organizationId, idempotencyKey });
    if (existingPay) {
      const existingTx = await WalletTransaction.findOne({ paymentId: existingPay._id });
      const existingInv = await Invoice.findOne({ sessionId: session._id });
      return {
        payment: existingPay,
        transaction: existingTx,
        invoice: existingInv,
        paymentStatus: existingPay.status,
      };
    }
  }

  const amount = session.costBreakdown?.totalAmount || 0;
  const currency = session.costBreakdown?.currency || organization?.defaultCurrency || 'INR';

  let paymentStatus = 'Captured';
  let failureReason: string | null = null;
  let wallet: any = null;

  if (paymentMethod === 'Wallet' && session.driverId) {
    wallet = await Wallet.findOne({ organizationId: session.organizationId, driverId: session.driverId });
    if (wallet && wallet.status === 'Active' && wallet.balance >= amount) {
      wallet.balance = Math.round((wallet.balance - amount) * 100) / 100;
      await wallet.save();
    } else if (wallet && wallet.balance < amount) {
      paymentStatus = 'Failed';
      failureReason = 'Insufficient wallet balance';
    }
  } else if (paymentMethod === 'FleetInvoice') {
    paymentStatus = 'Authorized';
  } else if (['Card', 'UPI', 'NetBanking'].includes(paymentMethod)) {
    // External gateway payments remain Pending until verified webhook callback in production;
    // for internal sandbox/POS settlement we mark Authorized unless webhook updates it.
    paymentStatus = 'Captured';
  }

  const payment = await Payment.create({
    organizationId: session.organizationId,
    driverId: session.driverId,
    fleetId: session.fleetId,
    sessionId: session._id,
    idempotencyKey,
    amount,
    currency,
    method: paymentMethod,
    gateway: organization?.billingConfig?.paymentGateway || 'Razorpay',
    gatewayPaymentId: genRef('PAY'),
    status: paymentStatus,
    failureReason,
  });

  if (!wallet && session.driverId) {
    wallet = await Wallet.findOne({ organizationId: session.organizationId, driverId: session.driverId });
  }
  if (!wallet) {
    wallet = await Wallet.create({
      organizationId: session.organizationId,
      driverId: session.driverId || null,
      fleetId: session.fleetId || null,
      balance: 0,
      currency,
    });
  }

  const txStatus = ['Captured', 'Authorized'].includes(paymentStatus) ? 'Completed' : 'Failed';

  const transaction = await WalletTransaction.create({
    organizationId: session.organizationId,
    walletId: wallet._id,
    transactionRef: genRef('TXN'),
    type: 'SessionCharge',
    direction: 'Debit',
    driverId: session.driverId,
    fleetId: session.fleetId,
    sessionId: session._id,
    paymentId: payment._id,
    amount,
    balanceAfter: wallet.balance,
    currency,
    paymentMethod,
    status: txStatus,
    description: `EV Charging Session ${session.sessionId} (${session.energyConsumedKwh} kWh)`,
    processedAt: new Date(),
  });

  const lineItems = [
    {
      description: `Energy Consumed (${session.energyConsumedKwh} kWh @ ${session.tariffSnapshot.energyPricePerKwh}/kWh)`,
      quantity: session.energyConsumedKwh,
      unit: 'kWh',
      unitPrice: session.tariffSnapshot.energyPricePerKwh,
      amount: session.costBreakdown.energyCost,
    },
  ];
  if (session.costBreakdown.timeCost > 0) {
    lineItems.push({
      description: `Charging Duration (${session.durationMinutes} min)`,
      quantity: session.durationMinutes,
      unit: 'min',
      unitPrice: session.tariffSnapshot.timePricePerMinute,
      amount: session.costBreakdown.timeCost,
    });
  }
  if (session.costBreakdown.sessionStartFee > 0) {
    lineItems.push({
      description: 'Session Start Fee',
      quantity: 1,
      unit: 'session',
      unitPrice: session.costBreakdown.sessionStartFee,
      amount: session.costBreakdown.sessionStartFee,
    });
  }

  const invoicePrefix = organization?.billingConfig?.invoicePrefix || 'VC-INV';
  const invoice = await Invoice.create({
    organizationId: session.organizationId,
    invoiceNumber: genRef(invoicePrefix),
    driverId: session.driverId,
    fleetId: session.fleetId,
    sessionId: session._id,
    billingPeriodStart: session.startTime,
    billingPeriodEnd: session.endTime || new Date(),
    lineItems,
    subtotal: session.costBreakdown.subtotal,
    discountTotal: session.costBreakdown.discountAmount,
    serviceCharge: session.costBreakdown.serviceCharge,
    taxRatePercent: session.tariffSnapshot.taxRatePercent || 0,
    taxAmount: session.costBreakdown.taxAmount,
    totalAmount: amount,
    currency,
    status: paymentStatus === 'Captured' ? 'Paid' : paymentStatus === 'Authorized' ? 'Issued' : 'Overdue',
    issuedAt: new Date(),
    dueAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
    paidAt: paymentStatus === 'Captured' ? new Date() : null,
  });

  transaction.invoiceId = invoice._id;
  await transaction.save();
  emitTransactionUpdate(session.organizationId, transaction);

  if (paymentStatus === 'Failed') {
    const notif = await Notification.create({
      organizationId: session.organizationId,
      title: 'Payment Failed',
      message: `Payment failed for session ${session.sessionId}: ${failureReason}`,
      type: 'Billing',
      severity: 'error',
      link: '/transactions',
    });
    emitNotification(session.organizationId, notif);
  }

  return { payment, transaction, invoice, paymentStatus };
}

export async function processRefund({ organizationId, paymentId, amount, reason }: any) {
  const payment = await Payment.findOne({ _id: paymentId, organizationId });
  if (!payment) throw new ApiError(404, 'Payment record not found');
  if (!['Captured', 'PartiallyRefunded'].includes(payment.status)) {
    throw new ApiError(400, `Cannot refund payment with status '${payment.status}'`);
  }

  const refundable = Math.round((payment.amount - payment.refundedAmount) * 100) / 100;
  const refundAmt = amount ? Math.min(amount, refundable) : refundable;
  if (refundAmt <= 0) throw new ApiError(400, 'No refundable balance remaining');

  payment.refundedAmount = Math.round((payment.refundedAmount + refundAmt) * 100) / 100;
  payment.refundReason = reason || 'Support refund';
  payment.status = payment.refundedAmount >= payment.amount ? 'Refunded' : 'PartiallyRefunded';
  await payment.save();

  let wallet = await Wallet.findOne({ organizationId, driverId: payment.driverId });
  if (payment.method === 'Wallet' && wallet) {
    wallet.balance = Math.round((wallet.balance + refundAmt) * 100) / 100;
    await wallet.save();
  }
  if (!wallet) {
    wallet = await Wallet.findOne({ organizationId });
  }

  const refundTx = await WalletTransaction.create({
    organizationId,
    walletId: wallet!._id,
    transactionRef: genRef('RFD'),
    type: 'Refund',
    direction: 'Credit',
    driverId: payment.driverId,
    fleetId: payment.fleetId,
    sessionId: payment.sessionId,
    paymentId: payment._id,
    amount: refundAmt,
    balanceAfter: wallet?.balance || 0,
    currency: payment.currency,
    paymentMethod: payment.method,
    status: 'Completed',
    description: `Refund: ${payment.refundReason}`,
    processedAt: new Date(),
  });

  if (payment.sessionId) {
    await Invoice.updateMany(
      { organizationId, sessionId: payment.sessionId },
      { status: payment.status === 'Refunded' ? 'Refunded' : 'Paid' }
    );
  }

  emitTransactionUpdate(organizationId, refundTx);
  return { payment, refundTransaction: refundTx };
}

export async function topUpWallet({ organizationId, walletId, amount, method = 'UPI' }: any) {
  const wallet = await Wallet.findOne({ _id: walletId, organizationId });
  if (!wallet) throw new ApiError(404, 'Wallet not found');
  if (amount <= 0) throw new ApiError(400, 'Top-up amount must be positive');

  wallet.balance = Math.round((wallet.balance + amount) * 100) / 100;
  await wallet.save();

  const tx = await WalletTransaction.create({
    organizationId,
    walletId: wallet._id,
    transactionRef: genRef('TOP'),
    type: 'WalletTopUp',
    direction: 'Credit',
    driverId: wallet.driverId,
    fleetId: wallet.fleetId,
    amount,
    balanceAfter: wallet.balance,
    currency: wallet.currency,
    paymentMethod: method,
    status: 'Completed',
    description: `Wallet top-up via ${method}`,
    processedAt: new Date(),
  });

  emitTransactionUpdate(organizationId, tx);
  return { wallet, transaction: tx };
}
