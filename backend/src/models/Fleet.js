import mongoose from 'mongoose';

const fleetSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    companyName: { type: String, required: true, trim: true },
    contactName: { type: String, required: true, trim: true },
    contactEmail: { type: String, required: true, lowercase: true, trim: true },
    contactPhone: { type: String, trim: true },
    billingCycle: { type: String, enum: ['Weekly', 'Monthly', 'Prepaid'], default: 'Monthly' },
    discountPercent: { type: Number, default: 10, min: 0, max: 100 },
    monthlyBudget: { type: Number, default: 100000, min: 0 },
    managerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: ['Active', 'Suspended', 'Inactive'], default: 'Active', index: true },
  },
  { timestamps: true }
);

fleetSchema.index({ organizationId: 1, code: 1 }, { unique: true });

export const Fleet = mongoose.model('Fleet', fleetSchema);
