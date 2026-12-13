import mongoose from 'mongoose';
import { CONNECTOR_STANDARDS } from '../constants/statuses.js';

const vehicleSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    fleetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fleet', default: null, index: true },
    make: { type: String, required: true, trim: true },
    model: { type: String, required: true, trim: true },
    year: { type: Number, min: 2010, max: 2035, default: 2024 },
    vin: { type: String, trim: true, uppercase: true },
    licensePlate: { type: String, required: true, trim: true, uppercase: true },
    batteryCapacityKwh: { type: Number, required: true, min: 5, max: 1000 },
    maxAcPowerKw: { type: Number, default: 11, min: 1 },
    maxDcPowerKw: { type: Number, default: 150, min: 1 },
    supportedConnectors: [{ type: String, enum: CONNECTOR_STANDARDS }],
    status: { type: String, enum: ['Active', 'Inactive', 'Maintenance'], default: 'Active' },
  },
  { timestamps: true }
);

vehicleSchema.index({ organizationId: 1, licensePlate: 1 }, { unique: true });

export const Vehicle = mongoose.model('Vehicle', vehicleSchema);
