import crypto from 'crypto';
import { Charger, Connector, Driver, EVSE, Reservation } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { emitConnectorStatus } from './socketService.js';

export async function releaseExpiredReservations(organizationId = null) {
  const now = new Date();
  const query = {
    status: 'Confirmed',
    expiresAt: { $lte: now },
  };
  if (organizationId) query.organizationId = organizationId;

  const expired = await Reservation.find(query);
  for (const resv of expired) {
    resv.status = 'Expired';
    await resv.save();
    const conn = await Connector.findById(resv.connectorId);
    if (conn && conn.status === 'Reserved') {
      conn.status = 'Available';
      conn.lastStatusUpdate = now;
      await conn.save();
      emitConnectorStatus(resv.organizationId, conn);
    }
  }
  return expired.length;
}

export async function createReservation({
  organizationId,
  connectorId,
  driverId,
  vehicleId = null,
  startTime,
  endTime,
  reservationFee = 50,
  currency = 'INR',
}) {
  await releaseExpiredReservations(organizationId);

  const start = new Date(startTime);
  const end = new Date(endTime);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    throw new ApiError(400, 'End time must be after start time.');
  }

  const connector = await Connector.findOne({ _id: connectorId, organizationId });
  if (!connector) throw new ApiError(404, 'Connector not found');
  if (['Faulted', 'Unavailable'].includes(connector.status)) {
    throw new ApiError(409, `Connector '${connector.portId}' is currently '${connector.status}'.`);
  }

  const [charger, evse, driver] = await Promise.all([
    Charger.findOne({ _id: connector.chargerId, organizationId }),
    EVSE.findOne({ _id: connector.evseId, organizationId }),
    Driver.findOne({ _id: driverId, organizationId }),
  ]);

  if (!charger || !evse) throw new ApiError(404, 'Charger or EVSE not found');
  if (!driver) throw new ApiError(404, 'Driver not found');

  // Check overlapping reservations for same connector
  const conflict = await Reservation.findOne({
    organizationId,
    connectorId: connector._id,
    status: { $in: ['Confirmed', 'Active'] },
    startTime: { $lt: end },
    endTime: { $gt: start },
  });

  if (conflict) {
    throw new ApiError(
      409,
      `Conflicting reservation (${conflict.reservationCode}) exists on this connector for the selected time window.`
    );
  }

  const expiresAt = new Date(start.getTime() + 15 * 60 * 1000);
  const code = `RSV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const reservation = await Reservation.create({
    organizationId,
    locationId: connector.locationId,
    chargerId: charger._id,
    evseId: evse._id,
    connectorId: connector._id,
    driverId: driver._id,
    vehicleId,
    reservationCode: code,
    startTime: start,
    endTime: end,
    expiresAt,
    reservationFee,
    currency,
    status: 'Confirmed',
  });

  if (start <= new Date(Date.now() + 30 * 60 * 1000) && connector.status === 'Available') {
    connector.status = 'Reserved';
    connector.lastStatusUpdate = new Date();
    await connector.save();
    emitConnectorStatus(organizationId, connector);
  }

  return reservation;
}
