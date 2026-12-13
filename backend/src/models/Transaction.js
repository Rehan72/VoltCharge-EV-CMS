import mongoose from 'mongoose';
import { CURRENCIES, PAYMENT_METHODS, TRANSACTION_STATUSES } from '../constants/statuses.js';

const transactionSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    transactionRef: { type: String, required: true, trim: true, uppercase: true },
    type: {
      type: String,
      enum: ['SessionCharge', 'WalletTopUp', 'ReservationFee', 'Refund', 'FleetSettlement'],
      required: true,
    },
    direction: { type: String, enum: ['Credit', 'Debit'], default: 'Credit' },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', default: null, index: true },
    fleetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fleet', default: null, index: true },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChargingSession', default: null },
    paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true },
    status: { type: String, enum: TRANSACTION_STATUSES, default: 'Completed', index: true },
    description: { type: String, trim: true },
    processedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

transactionSchema.index({ organizationId: 1, transactionRef: 1 }, { unique: true });

export const Transaction = mongoose.model('Transaction', transactionSchema);
