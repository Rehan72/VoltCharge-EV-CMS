import mongoose from 'mongoose';

const taxConfigurationSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    taxType: { type: String, enum: ['GST', 'VAT', 'ServiceTax', 'Custom'], default: 'Custom' },
    ratePercent: { type: Number, required: true, min: 0, max: 100 },
    taxInclusive: { type: Boolean, default: false },
    appliesTo: [{ type: String, enum: ['Energy', 'Time', 'SessionFee', 'Parking', 'Idle', 'ServiceCharge', 'Subtotal'] }],
    priority: { type: Number, default: 100, min: 0 },
    effectiveFrom: { type: Date, required: true, default: Date.now },
    effectiveTo: { type: Date, default: null },
    status: { type: String, enum: ['Active', 'Inactive', 'Scheduled', 'Expired'], default: 'Active', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

taxConfigurationSchema.index({ organizationId: 1, code: 1 }, { unique: true });

export const TaxConfiguration = mongoose.model('TaxConfiguration', taxConfigurationSchema);
