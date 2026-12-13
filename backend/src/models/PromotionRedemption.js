import mongoose from 'mongoose';

const promotionRedemptionSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    promotionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Promotion', required: true, index: true },
    chargingSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChargingSession', required: true, index: true },
    status: { type: String, enum: ['Reserved', 'Consumed', 'Released'], default: 'Reserved', index: true },
    reservedAt: { type: Date, default: Date.now },
    consumedAt: { type: Date, default: null },
    releasedAt: { type: Date, default: null },
  },
  { timestamps: false }
);

promotionRedemptionSchema.index({ organizationId: 1, promotionId: 1, chargingSessionId: 1 }, { unique: true });

export const PromotionRedemption = mongoose.model('PromotionRedemption', promotionRedemptionSchema);
