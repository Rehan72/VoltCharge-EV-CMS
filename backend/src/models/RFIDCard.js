import mongoose from 'mongoose';

const rfidCardSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    uid: { type: String, required: true, trim: true, uppercase: true },
    cardNumber: { type: String, required: true, trim: true },
    label: { type: String, trim: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', default: null, index: true },
    fleetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fleet', default: null },
    status: { type: String, enum: ['Active', 'Blocked', 'Expired', 'Lost'], default: 'Active', index: true },
    issuedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date },
    lastUsedAt: { type: Date },
  },
  { timestamps: true }
);

rfidCardSchema.index({ organizationId: 1, uid: 1 }, { unique: true });

export const RFIDCard = mongoose.model('RFIDCard', rfidCardSchema);
