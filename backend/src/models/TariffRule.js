import mongoose from 'mongoose';

const tariffRuleSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    tariffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tariff', required: true, index: true },
    name: { type: String, required: true, trim: true },
    dayType: { type: String, enum: ['All', 'Weekday', 'Weekend', 'Holiday'], default: 'All' },
    daysOfWeek: [{ type: Number, min: 0, max: 6 }],
    startTime: { type: String, required: true, default: '00:00' },
    endTime: { type: String, required: true, default: '23:59' },
    timezone: { type: String, default: 'UTC', trim: true },
    effectiveFrom: { type: Date, default: null },
    effectiveTo: { type: Date, default: null },
    holidayDates: [{ type: String }],
    rateType: { type: String, enum: ['Peak', 'OffPeak', 'Standard'], default: 'Standard' },
    energyPricePerKwh: { type: Number, min: 0 },
    timePricePerMinute: { type: Number, min: 0 },
    multiplier: { type: Number, default: 1, min: 0.1, max: 10 },
    priority: { type: Number, default: 100 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const TariffRule = mongoose.model('TariffRule', tariffRuleSchema);
