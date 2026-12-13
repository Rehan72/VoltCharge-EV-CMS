import mongoose from 'mongoose';
import { WORK_ORDER_STATUSES } from '../constants/statuses.js';

const workOrderSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    workOrderNumber: { type: String, required: true, trim: true, uppercase: true },
    ticketId: { type: mongoose.Schema.Types.ObjectId, ref: 'MaintenanceTicket', default: null, index: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
    chargerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Charger', required: true },
    technicianName: { type: String, required: true, trim: true },
    technicianPhone: { type: String, trim: true },
    title: { type: String, required: true, trim: true },
    instructions: { type: String, trim: true },
    scheduledDate: { type: Date, required: true },
    completedDate: { type: Date, default: null },
    status: { type: String, enum: WORK_ORDER_STATUSES, default: 'Scheduled', index: true },
    partsUsed: [{ type: String }],
    laborCost: { type: Number, default: 0, min: 0 },
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

workOrderSchema.index({ organizationId: 1, workOrderNumber: 1 }, { unique: true });

export const WorkOrder = mongoose.model('WorkOrder', workOrderSchema);
