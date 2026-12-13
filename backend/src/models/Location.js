import mongoose from 'mongoose';
import { ACCESS_TYPES, LOCATION_STATUSES } from '../constants/statuses.js';

const locationSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    siteId: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    country: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true, index: true },
    postalCode: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    geo: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [0, 0] },
    },
    photos: [{ type: String }],
    contactPerson: { type: String, trim: true },
    contactPhone: { type: String, trim: true },
    operatingHours: {
      is24x7: { type: Boolean, default: true },
      openTime: { type: String, default: '00:00' },
      closeTime: { type: String, default: '23:59' },
    },
    parkingCapacity: { type: Number, default: 20, min: 0 },
    amenities: [{ type: String }],
    accessType: { type: String, enum: ACCESS_TYPES, default: 'Public' },
    status: { type: String, enum: LOCATION_STATUSES, default: 'Active', index: true },
    gridCapacityKw: { type: Number, default: 500, min: 0 },
    solarCapacityKw: { type: Number, default: 0, min: 0 },
    operatorName: { type: String, default: 'VoltCharge Network' },
  },
  { timestamps: true }
);

locationSchema.index({ organizationId: 1, siteId: 1 }, { unique: true });
locationSchema.index({ geo: '2dsphere' });

locationSchema.pre('save', function (next) {
  this.geo = {
    type: 'Point',
    coordinates: [this.longitude, this.latitude],
  };
  next();
});

export const Location = mongoose.model('Location', locationSchema);
