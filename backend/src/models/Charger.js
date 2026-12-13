import mongoose from 'mongoose';
import {
  CHARGER_POWER_RATINGS,
  CHARGER_STATUSES,
  CHARGER_TYPES,
  OCPP_VERSIONS,
} from '../constants/statuses.js';

const chargerSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', default: null },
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
    ipAddress: { type: String, trim: true },
    installationDate: { type: Date, default: Date.now },
    warrantyDate: { type: Date },
    lastHeartbeat: { type: Date, default: Date.now },
    status: { type: String, enum: CHARGER_STATUSES, default: 'Online', index: true },
    loadBalanceGroup: { type: String, trim: true, default: 'Default-Group' },
    smartChargingEnabled: { type: Boolean, default: true },
    totalEnergyDeliveredKwh: { type: Number, default: 0, min: 0 },
    downtimeMinutes: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

chargerSchema.index({ organizationId: 1, chargerId: 1 }, { unique: true });
chargerSchema.index({ organizationId: 1, serialNumber: 1 }, { unique: true });

export const Charger = mongoose.model('Charger', chargerSchema);
