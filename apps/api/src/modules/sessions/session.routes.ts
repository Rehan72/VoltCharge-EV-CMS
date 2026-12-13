import { Router } from 'express';
import { ChargingSession, MeterValue, Reservation } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildSearchFilter, parsePagination } from '../../utils/queryHelpers.js';
import { authenticate, enforceTenant, requirePermission } from '../../middleware/index.js';
import { PERMISSIONS } from '../../constants/roles.js';
import {
  recordSessionMeterValue,
  startChargingSession,
  stopChargingSession,
} from '../../services/sessionService.js';
import { createReservation, releaseExpiredReservations } from '../../services/reservationService.js';

export const sessionRouter = Router();
sessionRouter.use(authenticate, enforceTenant);

sessionRouter.get(
  '/sessions',
  requirePermission(PERMISSIONS.SESSIONS_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const filter: any = { organizationId: req.tenantId };
    if (req.locationScopeIds?.length) filter.locationId = { $in: req.locationScopeIds };
    if (req.fleetScopeId) filter.fleetId = req.fleetScopeId;
    if (req.driverScopeId) filter.driverId = req.driverScopeId;
    if (req.query.status) filter.status = req.query.status;
    const sf = buildSearchFilter(req.query.search, ['sessionId', 'transactionId']);
    if (sf) Object.assign(filter, sf);

    const [items, total] = await Promise.all([
      ChargingSession.find(filter)
        .populate('locationId', 'name siteId city')
        .populate('chargerId', 'name chargerId chargerType maxPowerKw isSimulated')
        .populate('evseId', 'evseId evseNumber')
        .populate('connectorId', 'portId standard powerType maxPowerKw')
        .populate('driverId', 'name driverCode email')
        .populate('vehicleId', 'make model licensePlate')
        .sort({ startTime: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ChargingSession.countDocuments(filter),
    ]);
    return ApiResponse.paginated(res, items, total, page, limit);
  })
);

sessionRouter.get(
  '/sessions/:id/meter-values',
  requirePermission(PERMISSIONS.SESSIONS_VIEW),
  asyncHandler(async (req: any, res) => {
    const samples = await MeterValue.find({
      organizationId: req.tenantId,
      sessionId: req.params.id,
    })
      .sort({ timestamp: 1 })
      .limit(250)
      .lean();
    return ApiResponse.success(res, samples);
  })
);

sessionRouter.post(
  '/sessions/start',
  requirePermission(PERMISSIONS.SESSIONS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const result = await startChargingSession({
      organizationId: req.tenantId,
      ...req.body,
    });
    return ApiResponse.success(res, result, 'Session started', 201);
  })
);

sessionRouter.patch(
  '/sessions/:id/telemetry',
  requirePermission(PERMISSIONS.SESSIONS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const result = await recordSessionMeterValue({
      organizationId: req.tenantId,
      sessionId: req.params.id,
      ...req.body,
    });
    return ApiResponse.success(res, result, 'Telemetry recorded');
  })
);

sessionRouter.post(
  '/sessions/:id/stop',
  requirePermission(PERMISSIONS.SESSIONS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const result = await stopChargingSession({
      organizationId: req.tenantId,
      sessionId: req.params.id,
      ...req.body,
    });
    return ApiResponse.success(res, result, 'Session stopped');
  })
);

sessionRouter.get(
  '/reservations',
  requirePermission(PERMISSIONS.RESERVATIONS_VIEW),
  asyncHandler(async (req: any, res) => {
    await releaseExpiredReservations(req.tenantId);
    const { page, limit, skip } = parsePagination(req.query);
    const filter: any = { organizationId: req.tenantId };
    if (req.driverScopeId) filter.driverId = req.driverScopeId;
    if (req.query.status) filter.status = req.query.status;

    const [items, total] = await Promise.all([
      Reservation.find(filter)
        .populate('locationId', 'name siteId city')
        .populate('chargerId', 'name chargerId')
        .populate('connectorId', 'portId standard maxPowerKw')
        .populate('driverId', 'name driverCode phone')
        .sort({ startTime: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Reservation.countDocuments(filter),
    ]);
    return ApiResponse.paginated(res, items, total, page, limit);
  })
);

sessionRouter.post(
  '/reservations',
  requirePermission(PERMISSIONS.RESERVATIONS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const r = await createReservation({ organizationId: req.tenantId, ...req.body });
    return ApiResponse.success(res, r, 'Reservation confirmed', 201);
  })
);

sessionRouter.post(
  '/reservations/:id/cancel',
  requirePermission(PERMISSIONS.RESERVATIONS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const r = await Reservation.findOne({ _id: req.params.id, organizationId: req.tenantId });
    if (!r) throw new ApiError(404, 'Reservation not found');
    r.status = 'Cancelled';
    r.cancelledAt = new Date();
    r.cancelReason = req.body.reason || 'Cancelled';
    await r.save();
    return ApiResponse.success(res, r, 'Reservation cancelled');
  })
);
