import mongoose from 'mongoose';
import { CURRENCIES } from '../constants/statuses.js';

const walletSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', default: null, index: true },
    fleetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fleet', default: null, index: true },
    balance: { type: Number, default: 0, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    autoTopUp: { type: Boolean, default: false },
    autoTopUpThreshold: { type: Number, default: 200 },
    autoTopUpAmount: { type: Number, default: 1000 },
    status: { type: String, enum: ['Active', 'Frozen'], default: 'Active' },
  },
  { timestamps: true }
);

export const Wallet = mongoose.model('Wallet', walletSchema);
