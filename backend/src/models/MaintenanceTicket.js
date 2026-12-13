import mongoose from 'mongoose';
import { TICKET_PRIORITIES, TICKET_STATUSES } from '../constants/statuses.js';

const maintenanceTicketSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    ticketNumber: { type: String, required: true, trim: true, uppercase: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Charger', required: true, index: true },
    evseId: { type: mongoose.Schema.Types.ObjectId, ref: 'EVSE', default: null },
    connectorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Connector', default: null },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['Hardware', 'Firmware', 'Network', 'Electrical', 'Connector', 'Preventive'],
      default: 'Hardware',
    },
    priority: { type: String, enum: TICKET_PRIORITIES, default: 'Medium', index: true },
    status: { type: String, enum: TICKET_STATUSES, default: 'Open', index: true },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    slaTargetAt: { type: Date },
    resolvedAt: { type: Date },
    downtimeMinutes: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

maintenanceTicketSchema.index({ organizationId: 1, ticketNumber: 1 }, { unique: true });

export const MaintenanceTicket = mongoose.model('MaintenanceTicket', maintenanceTicketSchema);
