import mongoose from 'mongoose';
import { EVSE_STATUSES } from '../constants/statuses.js';

const evseSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Charger', required: true, index: true },
    evseId: { type: String, required: true, trim: true, uppercase: true },
    evseNumber: { type: Number, required: true, min: 1 },
    maxPowerKw: { type: Number, required: true, min: 1 },
    meterSerial: { type: String, trim: true },
    status: { type: String, enum: EVSE_STATUSES, default: 'Available', index: true },
    capabilities: [{ type: String }],
  },
  { timestamps: true }
);

evseSchema.index({ organizationId: 1, evseId: 1 }, { unique: true });
evseSchema.index({ chargerId: 1, evseNumber: 1 }, { unique: true });

export const EVSE = mongoose.model('EVSE', evseSchema);
