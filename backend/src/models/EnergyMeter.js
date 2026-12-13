import mongoose from 'mongoose';

const energyMeterSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Charger', default: null, index: true },
    timestamp: { type: Date, required: true, default: Date.now, index: true },
    activePowerKw: { type: Number, required: true, min: 0 },
    energyDeliveredKwh: { type: Number, required: true, min: 0 },
    gridImportKw: { type: Number, default: 0, min: 0 },
    solarGenerationKw: { type: Number, default: 0, min: 0 },
    voltage: { type: Number, default: 400 },
    current: { type: Number, default: 0 },
    powerFactor: { type: Number, default: 0.98 },
    loadFactorPercent: { type: Number, default: 0, min: 0, max: 100 },
  },
  { timestamps: true }
);

export const EnergyMeter = mongoose.model('EnergyMeter', energyMeterSchema);
