import crypto from 'crypto';
import { Invoice, Payment, Transaction, Wallet, Notification } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { emitNotification, emitTransactionUpdate } from './socketService.js';

function genRef(prefix) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

export async function processSessionBilling({ session, organization, paymentMethod = 'Wallet' }) {
  const amount = session.costBreakdown?.totalAmount || 0;
  const currency = session.costBreakdown?.currency || organization?.defaultCurrency || 'INR';

  let paymentStatus = 'Captured';
  let failureReason = null;

  if (paymentMethod === 'Wallet' && session.driverId) {
    const wallet = await Wallet.findOne({
      organizationId: session.organizationId,
      driverId: session.driverId,
    });
    if (wallet && wallet.status === 'Active' && wallet.balance >= amount) {
      wallet.balance = Math.round((wallet.balance - amount) * 100) / 100;
      await wallet.save();
    } else if (wallet && wallet.balance < amount) {
      // Partial or failed wallet balance -> mark as Pending / Failed if insufficient
      paymentStatus = 'Failed';
      failureReason = 'Insufficient wallet balance';
    }
  } else if (paymentMethod === 'FleetInvoice') {
    paymentStatus = 'Authorized';
  }

  const payment = await Payment.create({
    organizationId: session.organizationId,
    driverId: session.driverId,
    fleetId: session.fleetId,
    sessionId: session._id,
    amount,
    currency,
    method: paymentMethod,
    gateway: organization?.billingConfig?.paymentGateway || 'Razorpay',
    gatewayPaymentId: genRef('PAY'),
    status: paymentStatus,
    failureReason,
  });

  const txStatus =
    paymentStatus === 'Captured' || paymentStatus === 'Authorized' ? 'Completed' : 'Failed';

  const transaction = await Transaction.create({
    organizationId: session.organizationId,
    transactionRef: genRef('TXN'),
    type: 'SessionCharge',
    direction: 'Credit',
    driverId: session.driverId,
    fleetId: session.fleetId,
    sessionId: session._id,
    paymentId: payment._id,
    amount,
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
  if (session.costBreakdown.fixedChargingFee > 0) {
    lineItems.push({
      description: 'Fixed Charging Fee',
      quantity: 1,
      unit: 'session',
      unitPrice: session.costBreakdown.fixedChargingFee,
      amount: session.costBreakdown.fixedChargingFee,
    });
  }
  if (session.costBreakdown.idleFee > 0) {
    lineItems.push({
      description: `Idle Fee (${session.idleMinutes} min total, ${session.tariffSnapshot.idleGracePeriodMinutes} min grace)`,
      quantity: Math.max(0, session.idleMinutes - (session.tariffSnapshot.idleGracePeriodMinutes || 0)),
      unit: 'min',
      unitPrice: session.tariffSnapshot.idleFeePerMinute,
      amount: session.costBreakdown.idleFee,
    });
  }
  if (session.costBreakdown.parkingFee > 0) {
    lineItems.push({
      description: 'Parking Fee',
      quantity: session.parkingMinutes || 0,
      unit: 'min',
      unitPrice: session.tariffSnapshot.parkingFeePerMinute || 0,
      amount: session.costBreakdown.parkingFee,
    });
  }
  if (session.costBreakdown.minimumFeeAdjustment > 0) {
    lineItems.push({
      description: 'Minimum Charging Fee Adjustment',
      quantity: 1,
      unit: 'session',
      unitPrice: session.costBreakdown.minimumFeeAdjustment,
      amount: session.costBreakdown.minimumFeeAdjustment,
    });
  }
  if (session.costBreakdown.maximumFeeAdjustment < 0) {
    lineItems.push({
      description: 'Maximum Session Fee Adjustment',
      quantity: 1,
      unit: 'session',
      unitPrice: session.costBreakdown.maximumFeeAdjustment,
      amount: session.costBreakdown.maximumFeeAdjustment,
    });
  }
  if (session.costBreakdown.serviceCharge > 0) {
    lineItems.push({
      description: 'Service Charge',
      quantity: 1,
      unit: 'session',
      unitPrice: session.costBreakdown.serviceCharge,
      amount: session.costBreakdown.serviceCharge,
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
    taxBreakdown: session.costBreakdown.taxes || [],
    taxInclusive: Boolean(session.tariffSnapshot.taxes?.length) &&
      session.tariffSnapshot.taxes.every((tax) => tax.taxInclusive),
    totalAmount: amount,
    currency,
    status: paymentStatus === 'Captured' ? 'Paid' : paymentStatus === 'Authorized' ? 'Issued' : 'Overdue',
    issuedAt: new Date(),
    dueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    paidAt: paymentStatus === 'Captured' ? new Date() : null,
  });

  transaction.invoiceId = invoice._id;
  await transaction.save();

  emitTransactionUpdate(session.organizationId, transaction);

  if (paymentStatus === 'Failed') {
    const notif = await Notification.create({
      organizationId: session.organizationId,
      title: 'Payment Failed',
      message: `Payment of ${currency} ${amount} failed for session ${session.sessionId}: ${failureReason}`,
      type: 'Billing',
      severity: 'error',
      link: '/transactions',
    });
    emitNotification(session.organizationId, notif);
  }

  return { payment, transaction, invoice, paymentStatus };
}

export async function processRefund({ organizationId, paymentId, amount, reason }) {
  const payment = await Payment.findOne({ _id: paymentId, organizationId });
  if (!payment) throw new ApiError(404, 'Payment record not found');
  if (!['Captured', 'PartiallyRefunded'].includes(payment.status)) {
    throw new ApiError(400, `Cannot refund payment with status '${payment.status}'`);
  }

  const refundable = Math.round((payment.amount - payment.refundedAmount) * 100) / 100;
  const refundAmt = amount ? Math.min(amount, refundable) : refundable;
  if (refundAmt <= 0) {
    throw new ApiError(400, 'No refundable balance remaining on this payment');
  }

  payment.refundedAmount = Math.round((payment.refundedAmount + refundAmt) * 100) / 100;
  payment.refundReason = reason || 'Customer support refund';
  payment.status = payment.refundedAmount >= payment.amount ? 'Refunded' : 'PartiallyRefunded';
  await payment.save();

  if (payment.method === 'Wallet' && payment.driverId) {
    await Wallet.findOneAndUpdate(
      { organizationId, driverId: payment.driverId },
      { $inc: { balance: refundAmt } }
    );
  }

  const refundTx = await Transaction.create({
    organizationId,
    transactionRef: genRef('RFD'),
    type: 'Refund',
    direction: 'Debit',
    driverId: payment.driverId,
    fleetId: payment.fleetId,
    sessionId: payment.sessionId,
    paymentId: payment._id,
    amount: refundAmt,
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

