import mongoose from 'mongoose';

const tariffVersionSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    tariffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tariff', required: true, index: true },
    version: { type: Number, required: true, min: 1 },
    action: { type: String, enum: ['Created', 'Updated', 'Activated', 'Archived'], required: true },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    changedAt: { type: Date, default: Date.now, immutable: true },
  },
  { timestamps: false }
);

tariffVersionSchema.index({ organizationId: 1, tariffId: 1, version: 1 }, { unique: true });

export const TariffVersion = mongoose.model('TariffVersion', tariffVersionSchema);
