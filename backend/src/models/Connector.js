import mongoose from 'mongoose';
import {
  CHARGER_TYPES,
  CONNECTOR_STANDARDS,
  CONNECTOR_STATUSES,
} from '../constants/statuses.js';

const connectorSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Charger', required: true, index: true },
    evseId: { type: mongoose.Schema.Types.ObjectId, ref: 'EVSE', required: true, index: true },
    portId: { type: String, required: true, trim: true, uppercase: true },
    connectorId: { type: Number, required: true, min: 1 },
    standard: { type: String, enum: CONNECTOR_STANDARDS, required: true },
    powerType: { type: String, enum: CHARGER_TYPES, required: true },
    maxPowerKw: { type: Number, required: true, min: 1 },
    maxVoltage: { type: Number, required: true, min: 100 },
    maxCurrent: { type: Number, required: true, min: 6 },
    status: { type: String, enum: CONNECTOR_STATUSES, default: 'Available', index: true },
    currentSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChargingSession', default: null },
    errorCode: { type: String, trim: true, default: null },
    faultDescription: { type: String, trim: true, default: null },
    lastStatusUpdate: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

connectorSchema.index({ organizationId: 1, portId: 1 }, { unique: true });
connectorSchema.index({ evseId: 1, connectorId: 1 }, { unique: true });

export const Connector = mongoose.model('Connector', connectorSchema);
