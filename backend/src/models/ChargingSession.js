import mongoose from 'mongoose';
import { CURRENCIES, PAYMENT_STATUSES, SESSION_STATUSES } from '../constants/statuses.js';

const tariffSnapshotSchema = new mongoose.Schema(
  {
    tariffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tariff' },
    name: String,
    code: String,
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    energyPricePerKwh: Number,
    timePricePerMinute: Number,
    sessionStartFee: Number,
    fixedChargingFee: Number,
    parkingFeePerMinute: Number,
    idleFeePerMinute: Number,
    idleGracePeriodMinutes: Number,
    taxRatePercent: Number,
    serviceChargePercent: Number,
    billingMethod: String,
    timezone: String,
    taxInclusive: Boolean,
    minimumChargingFee: Number,
    maximumSessionFee: Number,
    pricingComponents: { type: mongoose.Schema.Types.Mixed, default: {} },
    taxes: [{ type: mongoose.Schema.Types.Mixed }],
    promotions: [{ type: mongoose.Schema.Types.Mixed }],
    appliedPromotions: [{ type: mongoose.Schema.Types.Mixed }],
    tariffVersion: Number,
    appliedDiscountPercent: Number,
    appliedRuleName: String,
    capturedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const costBreakdownSchema = new mongoose.Schema(
  {
    energyCost: { type: Number, default: 0 },
    timeCost: { type: Number, default: 0 },
    sessionStartFee: { type: Number, default: 0 },
    fixedChargingFee: { type: Number, default: 0 },
    parkingFee: { type: Number, default: 0 },
    idleFee: { type: Number, default: 0 },
    subtotal: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    serviceCharge: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    taxes: [{ type: mongoose.Schema.Types.Mixed }],
    minimumFeeAdjustment: { type: Number, default: 0 },
    maximumFeeAdjustment: { type: Number, default: 0 },
    appliedPromotions: [{ type: mongoose.Schema.Types.Mixed }],
    totalAmount: { type: Number, default: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
  },
  { _id: false }
);

const chargingSessionSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Charger', required: true, index: true },
    evseId: { type: mongoose.Schema.Types.ObjectId, ref: 'EVSE', required: true, index: true },
    connectorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Connector', required: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    vehicleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', default: null },
    fleetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fleet', default: null, index: true },
    rfidCardId: { type: mongoose.Schema.Types.ObjectId, ref: 'RFIDCard', default: null },
    tariffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tariff', required: true },
    sessionId: { type: String, required: true, trim: true, uppercase: true },
    transactionId: { type: String, required: true, trim: true, uppercase: true },
    startTime: { type: Date, required: true, default: Date.now, index: true },
    endTime: { type: Date, default: null },
    meterStartKwh: { type: Number, required: true, min: 0, default: 0 },
    meterStopKwh: { type: Number, min: 0, default: null },
    energyConsumedKwh: { type: Number, default: 0, min: 0 },
    currentPowerKw: { type: Number, default: 0, min: 0 },
    stateOfChargePercent: { type: Number, min: 0, max: 100, default: 25 },
    durationMinutes: { type: Number, default: 0, min: 0 },
    parkingMinutes: { type: Number, default: 0, min: 0 },
    idleMinutes: { type: Number, default: 0, min: 0 },
    tariffSnapshot: { type: tariffSnapshotSchema, required: true },
    costBreakdown: { type: costBreakdownSchema, default: () => ({}) },
    paymentMethod: { type: String, default: 'Wallet' },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'Pending', index: true },
    status: { type: String, enum: SESSION_STATUSES, default: 'Active', index: true },
    stopReason: { type: String, trim: true },
    errorCode: { type: String, trim: true },
    errorMessage: { type: String, trim: true },
    authMethod: { type: String, enum: ['App', 'RFID', 'Remote', 'PlugAndCharge'], default: 'App' },
  },
  { timestamps: true }
);

chargingSessionSchema.index({ organizationId: 1, sessionId: 1 }, { unique: true });
// Enforce at database level that a connector cannot have multiple active/preparing/suspended sessions
chargingSessionSchema.index(
  { connectorId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['Preparing', 'Active', 'Suspended'] } },
  }
);

export const ChargingSession = mongoose.model('ChargingSession', chargingSessionSchema);
