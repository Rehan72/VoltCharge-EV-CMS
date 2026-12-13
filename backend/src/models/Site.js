import mongoose from 'mongoose';
import { ACCESS_TYPES, LOCATION_STATUSES } from '../constants/statuses.js';

const siteSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    siteCode: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    zoneName: { type: String, default: 'Main Charging Bay' },
    managerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    electricalPanelLimitKw: { type: Number, default: 500, min: 0 },
    parkingCapacity: { type: Number, default: 10, min: 0 },
    accessType: { type: String, enum: ACCESS_TYPES, default: 'Public' },
    status: { type: String, enum: LOCATION_STATUSES, default: 'Active' },
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

siteSchema.index({ organizationId: 1, siteCode: 1 }, { unique: true });

export const Site = mongoose.model('Site', siteSchema);
