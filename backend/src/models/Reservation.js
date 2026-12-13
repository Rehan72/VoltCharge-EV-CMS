import mongoose from 'mongoose';
import { CURRENCIES, RESERVATION_STATUSES } from '../constants/statuses.js';

const reservationSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Charger', required: true, index: true },
    evseId: { type: mongoose.Schema.Types.ObjectId, ref: 'EVSE', required: true },
    connectorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Connector', required: true, index: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    vehicleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', default: null },
    reservationCode: { type: String, required: true, trim: true, uppercase: true },
    startTime: { type: Date, required: true, index: true },
    endTime: { type: Date, required: true, index: true },
    expiresAt: { type: Date, required: true },
    reservationFee: { type: Number, default: 50, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    cancellationPolicy: {
      type: String,
      default: 'Free cancellation up to 15 minutes before reservation start.',
    },
    status: { type: String, enum: RESERVATION_STATUSES, default: 'Confirmed', index: true },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, trim: true },
  },
  { timestamps: true }
);

reservationSchema.index({ organizationId: 1, reservationCode: 1 }, { unique: true });

export const Reservation = mongoose.model('Reservation', reservationSchema);
