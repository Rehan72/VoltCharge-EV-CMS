import mongoose from 'mongoose';

const tariffAssignmentSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    tariffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tariff', required: true, index: true },
    scopeType: {
      type: String,
      enum: ['Organization', 'Location', 'Charger', 'EVSE', 'Connector', 'Fleet', 'Membership'],
      required: true,
      index: true,
    },
    targetId: { type: mongoose.Schema.Types.ObjectId, default: null },
    membershipTier: { type: String, trim: true, default: null },
    priority: { type: Number, default: 100, min: 0 },
    effectiveFrom: { type: Date, required: true, default: Date.now },
    effectiveTo: { type: Date, default: null },
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

tariffAssignmentSchema.index({ organizationId: 1, scopeType: 1, targetId: 1, membershipTier: 1, status: 1 });

export const TariffAssignment = mongoose.model('TariffAssignment', tariffAssignmentSchema);
