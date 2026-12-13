import mongoose from 'mongoose';
import { CURRENCIES } from '../constants/statuses.js';

const tariffSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    description: { type: String, trim: true },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    billingMethod: {
      type: String,
      enum: ['Energy', 'Time', 'EnergyAndTime', 'Flat'],
      default: 'EnergyAndTime',
    },
    timezone: { type: String, default: 'UTC', trim: true },
    applicableChargerTypes: [{ type: String, enum: ['AC', 'DC'] }],
    applicableConnectors: [{ type: String, trim: true }],
    scopeType: {
      type: String,
      enum: ['Organization', 'Location', 'Charger', 'EVSE', 'Connector'],
      default: 'Organization',
      index: true,
    },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null },
    chargerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Charger', default: null },
    connectorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Connector', default: null },
    evseId: { type: mongoose.Schema.Types.ObjectId, ref: 'EVSE', default: null },
    energyPricePerKwh: { type: Number, required: true, min: 0 },
    timePricePerMinute: { type: Number, default: 0, min: 0 },
    sessionStartFee: { type: Number, default: 0, min: 0 },
    fixedChargingFee: { type: Number, default: 0, min: 0 },
    parkingFeePerMinute: { type: Number, default: 0, min: 0 },
    idleFeePerMinute: { type: Number, default: 0, min: 0 },
    idleGracePeriodMinutes: { type: Number, default: 15, min: 0 },
    minimumChargingFee: { type: Number, default: 0, min: 0 },
    maximumSessionFee: { type: Number, default: null, min: 0 },
    pricingComponents: {
      energy: { type: Boolean, default: true },
      time: { type: Boolean, default: true },
      sessionStart: { type: Boolean, default: true },
      fixedSession: { type: Boolean, default: true },
      parking: { type: Boolean, default: true },
      idle: { type: Boolean, default: true },
      minimum: { type: Boolean, default: false },
      maximum: { type: Boolean, default: false },
    },
    taxInclusive: { type: Boolean, default: false },
    taxConfigurationIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'TaxConfiguration' }],
    taxRatePercent: { type: Number, default: 0, min: 0, max: 100 },
    serviceChargePercent: { type: Number, default: 0, min: 0, max: 100 },
    fleetDiscountPercent: { type: Number, default: 0, min: 0, max: 100 },
    membershipDiscountPercent: { type: Number, default: 0, min: 0, max: 100 },
    effectiveFrom: { type: Date, required: true, default: Date.now },
    effectiveTo: { type: Date, default: null },
    isDefault: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['Draft', 'Active', 'Scheduled', 'Expired', 'Archived', 'Inactive'],
      default: 'Draft',
      index: true,
    },
    version: { type: Number, default: 1, min: 1 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

tariffSchema.index({ organizationId: 1, code: 1 }, { unique: true });

export const Tariff = mongoose.model('Tariff', tariffSchema);
