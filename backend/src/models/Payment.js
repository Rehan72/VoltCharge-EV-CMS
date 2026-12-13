import mongoose from 'mongoose';
import { CURRENCIES, PAYMENT_METHODS, PAYMENT_STATUSES } from '../constants/statuses.js';

const paymentSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', default: null, index: true },
    fleetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fleet', default: null },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChargingSession', default: null, index: true },
    reservationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Reservation', default: null },
    walletId: { type: mongoose.Schema.Types.ObjectId, ref: 'Wallet', default: null, index: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    gateway: { type: String, default: 'Razorpay' },
    gatewayOrderId: { type: String, trim: true },
    gatewayPaymentId: { type: String, trim: true },
    gatewayMethod: { type: String, trim: true },
    walletCreditedAt: { type: Date, default: null },
    status: { type: String, enum: PAYMENT_STATUSES, default: 'Pending', index: true },
    failureReason: { type: String, trim: true },
    refundedAmount: { type: Number, default: 0, min: 0 },
    refundReason: { type: String, trim: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

paymentSchema.index({ gatewayOrderId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ gatewayPaymentId: 1 }, { unique: true, sparse: true });

export const Payment = mongoose.model('Payment', paymentSchema);
