import mongoose from 'mongoose';
import { CURRENCIES } from '../constants/statuses.js';

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    plan: { type: String, enum: ['Starter', 'Growth', 'Enterprise'], default: 'Enterprise' },
    defaultCurrency: { type: String, enum: CURRENCIES, default: 'INR' },
    defaultTimezone: { type: String, default: 'Asia/Kolkata' },
    contactEmail: { type: String, required: true, lowercase: true, trim: true },
    contactPhone: { type: String, trim: true },
    address: { type: String, trim: true },
    taxId: { type: String, trim: true },
    billingConfig: {
      gstRatePercent: { type: Number, default: 18, min: 0, max: 100 },
      serviceChargePercent: { type: Number, default: 2, min: 0, max: 100 },
      invoicePrefix: { type: String, default: 'VC-INV' },
      paymentGateway: { type: String, enum: ['Razorpay', 'Stripe', 'MockGateway'], default: 'Razorpay' },
      autoInvoice: { type: Boolean, default: true },
    },
    ocppConfig: {
      endpointUrl: { type: String, default: 'wss://ocpp.voltcharge.io/ws' },
      heartbeatIntervalSec: { type: Number, default: 60 },
      meterValueIntervalSec: { type: Number, default: 30 },
      simulationEnabled: { type: Boolean, default: true },
    },
    status: { type: String, enum: ['Active', 'Suspended', 'Trial'], default: 'Active' },
  },
  { timestamps: true }
);

export const Organization = mongoose.model('Organization', organizationSchema);
