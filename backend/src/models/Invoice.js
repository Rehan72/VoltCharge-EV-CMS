import mongoose from 'mongoose';
import { CURRENCIES, INVOICE_STATUSES } from '../constants/statuses.js';

const invoiceLineItemSchema = new mongoose.Schema(
  {
    description: { type: String, required: true },
    quantity: { type: Number, required: true, default: 1 },
    unit: { type: String, default: 'unit' },
    unitPrice: { type: Number, required: true },
    amount: { type: Number, required: true },
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    invoiceNumber: { type: String, required: true, trim: true, uppercase: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', default: null, index: true },
    fleetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fleet', default: null, index: true },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChargingSession', default: null },
    billingPeriodStart: { type: Date },
    billingPeriodEnd: { type: Date },
    lineItems: [invoiceLineItemSchema],
    subtotal: { type: Number, required: true, min: 0 },
    discountTotal: { type: Number, default: 0, min: 0 },
    serviceCharge: { type: Number, default: 0, min: 0 },
    taxRatePercent: { type: Number, default: 0, min: 0 },
    taxBreakdown: [{ type: mongoose.Schema.Types.Mixed }],
    taxInclusive: { type: Boolean, default: false },
    taxAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    status: { type: String, enum: INVOICE_STATUSES, default: 'Issued', index: true },
    issuedAt: { type: Date, default: Date.now },
    dueAt: { type: Date },
    paidAt: { type: Date },
  },
  { timestamps: true }
);

invoiceSchema.index({ organizationId: 1, invoiceNumber: 1 }, { unique: true });

export const Invoice = mongoose.model('Invoice', invoiceSchema);
