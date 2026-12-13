import mongoose from 'mongoose';
import { CURRENCIES } from '../constants/statuses.js';

const promotionSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, uppercase: true, default: null },
    discountType: { type: String, enum: ['Percentage', 'FixedAmount'], required: true },
    value: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    maxDiscountAmount: { type: Number, min: 0, default: null },
    minimumTransactionAmount: { type: Number, min: 0, default: 0 },
    usageLimit: { type: Number, min: 1, default: null },
    usageCount: { type: Number, min: 0, default: 0 },
    startsAt: { type: Date, required: true },
    expiresAt: { type: Date, default: null },
    organizationIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Organization' }],
    locationIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Location' }],
    tariffIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Tariff' }],
    fleetIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Fleet' }],
    membershipTiers: [{ type: String, trim: true }],
    status: { type: String, enum: ['Draft', 'Active', 'Inactive', 'Expired'], default: 'Draft', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

promotionSchema.index(
  { organizationId: 1, code: 1 },
  { unique: true, partialFilterExpression: { code: { $type: 'string' } } }
);

export const Promotion = mongoose.model('Promotion', promotionSchema);
