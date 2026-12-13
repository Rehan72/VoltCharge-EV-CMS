import mongoose, { Schema } from 'mongoose';
import {
  ACCESS_TYPES,
  CHARGER_POWER_RATINGS,
  CHARGER_STATUSES,
  CHARGER_TYPES,
  CONNECTOR_STANDARDS,
  CONNECTOR_STATUSES,
  EVSE_STATUSES,
  LOCATION_STATUSES,
  OCPP_VERSIONS,
} from '../constants/statuses.js';

/* ===================== LOCATION ===================== */
const locationSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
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
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
locationSchema.index({ organizationId: 1, siteId: 1 }, { unique: true });
locationSchema.index({ geo: '2dsphere' });
locationSchema.pre('save', function (next) {
  this.geo = { type: 'Point', coordinates: [this.longitude, this.latitude] };
  next();
});
export const Location = mongoose.model('Location', locationSchema);

/* ===================== CHARGER ===================== */
const chargerSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    serialNumber: { type: String, required: true, trim: true },
    manufacturer: { type: String, required: true, trim: true },
    model: { type: String, required: true, trim: true },
    chargerType: { type: String, enum: CHARGER_TYPES, required: true },
    maxPowerKw: { type: Number, enum: CHARGER_POWER_RATINGS, required: true },
    maxVoltage: { type: Number, required: true, min: 100, max: 1200 },
    maxCurrent: { type: Number, required: true, min: 10, max: 1000 },
    portCount: { type: Number, required: true, min: 1, max: 12 },
    protocol: { type: String, enum: ['OCPP', 'ISO15118', 'Proprietary'], default: 'OCPP' },
    ocppVersion: { type: String, enum: OCPP_VERSIONS, default: '2.0.1' },
    firmwareVersion: { type: String, default: 'v2.4.1' },
    networkConnectivity: {
      type: String,
      enum: ['4G/LTE', 'Ethernet', 'Wi-Fi', '5G'],
      default: '4G/LTE',
    },
    chargerGroup: { type: String, trim: true, default: 'Default-Group' },
    installationDate: { type: Date, default: Date.now },
    warrantyDate: { type: Date },
    lastHeartbeat: { type: Date, default: Date.now },
    status: { type: String, enum: CHARGER_STATUSES, default: 'Online', index: true },
    smartChargingEnabled: { type: Boolean, default: true },
    totalEnergyDeliveredKwh: { type: Number, default: 0, min: 0 },
    downtimeMinutes: { type: Number, default: 0, min: 0 },
    isSimulated: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
chargerSchema.index({ organizationId: 1, chargerId: 1 }, { unique: true });
chargerSchema.index({ organizationId: 1, serialNumber: 1 }, { unique: true });
export const Charger = mongoose.model('Charger', chargerSchema);

/* ===================== EVSE (SEPARATE COLLECTION) ===================== */
const evseSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: Schema.Types.ObjectId, ref: 'Charger', required: true, index: true },
    evseId: { type: String, required: true, trim: true, uppercase: true },
    evseNumber: { type: Number, required: true, min: 1 },
    maxPowerKw: { type: Number, required: true, min: 1 },
    meterSerial: { type: String, trim: true },
    status: { type: String, enum: EVSE_STATUSES, default: 'Available', index: true },
  },
  { timestamps: true }
);
evseSchema.index({ organizationId: 1, evseId: 1 }, { unique: true });
evseSchema.index({ chargerId: 1, evseNumber: 1 }, { unique: true });
export const EVSE = mongoose.model('EVSE', evseSchema);

/* ===================== CONNECTOR / PORT (SEPARATE COLLECTION) ===================== */
const connectorSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: Schema.Types.ObjectId, ref: 'Charger', required: true, index: true },
    evseId: { type: Schema.Types.ObjectId, ref: 'EVSE', required: true, index: true },
    portId: { type: String, required: true, trim: true, uppercase: true },
    connectorId: { type: Number, required: true, min: 1 },
    qrCodePayload: { type: String, trim: true },
    standard: { type: String, enum: CONNECTOR_STANDARDS, required: true },
    powerType: { type: String, enum: CHARGER_TYPES, required: true },
    maxPowerKw: { type: Number, required: true, min: 1 },
    maxVoltage: { type: Number, required: true, min: 100 },
    maxCurrent: { type: Number, required: true, min: 6 },
    status: { type: String, enum: CONNECTOR_STATUSES, default: 'Available', index: true },
    currentSessionId: { type: Schema.Types.ObjectId, ref: 'ChargingSession', default: null },
    errorCode: { type: String, trim: true, default: null },
    faultDescription: { type: String, trim: true, default: null },
    lastStatusUpdate: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
connectorSchema.index({ organizationId: 1, portId: 1 }, { unique: true });
connectorSchema.index({ evseId: 1, connectorId: 1 }, { unique: true });
export const Connector = mongoose.model('Connector', connectorSchema);

/* ===================== OCPP CHARGER CONNECTION & EVENT ===================== */
const chargerConnectionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    chargerId: { type: Schema.Types.ObjectId, ref: 'Charger', required: true, index: true },
    chargerCode: { type: String, required: true, uppercase: true },
    ocppVersion: { type: String, enum: OCPP_VERSIONS, default: '2.0.1' },
    connectionState: { type: String, enum: ['Connected', 'Disconnected'], default: 'Connected' },
    origin: { type: String, enum: ['SIMULATOR', 'HARDWARE_GATEWAY'], default: 'SIMULATOR' },
    isSimulated: { type: Boolean, default: true },
    remoteAddress: { type: String },
    connectedAt: { type: Date, default: Date.now },
    disconnectedAt: { type: Date, default: null },
    lastHeartbeatAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
export const ChargerConnection = mongoose.model('ChargerConnection', chargerConnectionSchema);

const chargerEventSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    chargerId: { type: Schema.Types.ObjectId, ref: 'Charger', default: null, index: true },
    chargerCode: { type: String, required: true, uppercase: true, index: true },
    ocppVersion: { type: String, enum: OCPP_VERSIONS, default: '2.0.1' },
    eventType: { type: String, required: true, index: true },
    direction: { type: String, enum: ['Inbound', 'Outbound'], default: 'Inbound' },
    correlationId: { type: String, trim: true },
    isSimulated: { type: Boolean, default: true },
    origin: { type: String, enum: ['SIMULATOR', 'HARDWARE_GATEWAY'], default: 'SIMULATOR' },
    payload: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['Accepted', 'Rejected', 'Timeout', 'Error'], default: 'Accepted' },
  },
  { timestamps: true }
);
chargerEventSchema.index({ organizationId: 1, createdAt: -1 });
export const ChargerEvent = mongoose.model('ChargerEvent', chargerEventSchema);
