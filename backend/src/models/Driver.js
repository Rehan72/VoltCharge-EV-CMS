import mongoose from 'mongoose';

const driverSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    fleetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fleet', default: null, index: true },
    driverCode: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    licenseNumber: { type: String, trim: true },
    membershipTier: { type: String, enum: ['Standard', 'Silver', 'Gold', 'Enterprise'], default: 'Standard' },
    status: { type: String, enum: ['Active', 'Suspended', 'Inactive'], default: 'Active', index: true },
    totalEnergyKwh: { type: Number, default: 0, min: 0 },
    totalSessions: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

driverSchema.index({ organizationId: 1, driverCode: 1 }, { unique: true });

export const Driver = mongoose.model('Driver', driverSchema);
