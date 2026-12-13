import { ChargingSession, Reservation } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildSearchFilter, parsePagination, parseSort } from '../utils/queryHelpers.js';
import {
  startChargingSession,
  stopChargingSession,
  updateSessionTelemetry,
} from '../services/sessionService.js';
import { createReservation, releaseExpiredReservations } from '../services/reservationService.js';
import { recordAudit } from '../services/auditService.js';

/* ===================== CHARGING SESSIONS ===================== */
export const listSessions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, { startTime: -1 }, ['startTime', 'energyConsumedKwh', 'status']);

  const filter = { organizationId: req.tenantId };
  if (req.locationScopeIds?.length) filter.locationId = { $in: req.locationScopeIds };
  if (req.fleetScopeId) filter.fleetId = req.fleetScopeId;
  if (req.driverScopeId) filter.driverId = req.driverScopeId;

  if (req.query.status) filter.status = req.query.status;
  if (req.query.locationId) filter.locationId = req.query.locationId;
  if (req.query.chargerId) filter.chargerId = req.query.chargerId;
  if (req.query.driverId) filter.driverId = req.query.driverId;
  if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;

  const searchFilter = buildSearchFilter(req.query.search, ['sessionId', 'transactionId']);
  if (searchFilter) Object.assign(filter, searchFilter);

  const [sessions, total] = await Promise.all([
    ChargingSession.find(filter)
      .populate('locationId', 'name siteId city')
      .populate('chargerId', 'name chargerId chargerType maxPowerKw')
      .populate('evseId', 'evseId evseNumber')
      .populate('connectorId', 'portId standard powerType maxPowerKw')
      .populate('driverId', 'name driverCode email')
      .populate('vehicleId', 'make model licensePlate')
      .populate('fleetId', 'name code')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    ChargingSession.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, sessions, total, page, limit);
});

export const getSession = asyncHandler(async (req, res) => {
  const session = await ChargingSession.findOne({ _id: req.params.id, organizationId: req.tenantId })
    .populate('locationId')
    .populate('chargerId')
    .populate('evseId')
    .populate('connectorId')
    .populate('driverId')
    .populate('vehicleId')
    .populate('fleetId')
    .populate('rfidCardId')
    .lean();
  if (!session) throw new ApiError(404, 'Charging session not found');
  return ApiResponse.success(res, session);
});

export const startSession = asyncHandler(async (req, res) => {
  const result = await startChargingSession({
    organizationId: req.tenantId,
    ...req.body,
  });

  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'SESSION_STARTED',
    resourceType: 'ChargingSession',
    resourceId: result.session._id,
    details: { sessionId: result.session.sessionId, connectorId: req.body.connectorId },
  });

  return ApiResponse.success(res, result, 'Charging session started', 201);
});

export const updateTelemetry = asyncHandler(async (req, res) => {
  const session = await updateSessionTelemetry({
    organizationId: req.tenantId,
    sessionId: req.params.id,
    ...req.body,
  });
  return ApiResponse.success(res, session, 'Session telemetry updated');
});

export const stopSession = asyncHandler(async (req, res) => {
  const result = await stopChargingSession({
    organizationId: req.tenantId,
    sessionId: req.params.id,
    ...req.body,
  });

  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'SESSION_STOPPED',
    resourceType: 'ChargingSession',
    resourceId: result.session._id,
    details: {
      sessionId: result.session.sessionId,
      energyConsumedKwh: result.session.energyConsumedKwh,
      totalAmount: result.session.costBreakdown?.totalAmount,
    },
  });

  return ApiResponse.success(res, result, 'Charging session completed');
});

/* ===================== RESERVATIONS ===================== */
export const listReservations = asyncHandler(async (req, res) => {
  await releaseExpiredReservations(req.tenantId);
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { organizationId: req.tenantId };
  if (req.driverScopeId) filter.driverId = req.driverScopeId;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.locationId) filter.locationId = req.query.locationId;

  const [items, total] = await Promise.all([
    Reservation.find(filter)
      .populate('locationId', 'name siteId city')
      .populate('chargerId', 'name chargerId')
      .populate('connectorId', 'portId standard maxPowerKw')
      .populate('driverId', 'name driverCode phone')
      .populate('vehicleId', 'make model licensePlate')
      .sort({ startTime: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Reservation.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, items, total, page, limit);
});

export const bookReservation = asyncHandler(async (req, res) => {
  const reservation = await createReservation({
    organizationId: req.tenantId,
    ...req.body,
  });
  return ApiResponse.success(res, reservation, 'Port reservation confirmed', 201);
});

export const cancelReservation = asyncHandler(async (req, res) => {
  const reservation = await Reservation.findOne({ _id: req.params.id, organizationId: req.tenantId });
  if (!reservation) throw new ApiError(404, 'Reservation not found');
  if (!['Confirmed', 'Active'].includes(reservation.status)) {
    throw new ApiError(400, `Cannot cancel reservation in status '${reservation.status}'`);
  }

  reservation.status = 'Cancelled';
  reservation.cancelledAt = new Date();
  reservation.cancelReason = req.body.reason || 'Cancelled by user';
  await reservation.save();

  return ApiResponse.success(res, reservation, 'Reservation cancelled');
});
