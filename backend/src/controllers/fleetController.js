import { ChargingSession, Driver, Fleet, RFIDCard, Vehicle, Wallet } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildSearchFilter, parsePagination, parseSort } from '../utils/queryHelpers.js';

/* ===================== DRIVERS ===================== */
export const listDrivers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, { createdAt: -1 }, ['name', 'driverCode', 'totalEnergyKwh', 'createdAt']);

  const filter = { organizationId: req.tenantId };
  if (req.fleetScopeId) filter.fleetId = req.fleetScopeId;
  if (req.query.fleetId) filter.fleetId = req.query.fleetId;
  if (req.query.status) filter.status = req.query.status;

  const searchFilter = buildSearchFilter(req.query.search, ['name', 'driverCode', 'email', 'phone']);
  if (searchFilter) Object.assign(filter, searchFilter);

  const [drivers, total] = await Promise.all([
    Driver.find(filter).populate('fleetId', 'name code').sort(sort).skip(skip).limit(limit).lean(),
    Driver.countDocuments(filter),
  ]);

  const driverIds = drivers.map((d) => d._id);
  const [vehicles, rfids, wallets] = await Promise.all([
    Vehicle.find({ organizationId: req.tenantId, driverId: { $in: driverIds } }).lean(),
    RFIDCard.find({ organizationId: req.tenantId, driverId: { $in: driverIds } }).lean(),
    Wallet.find({ organizationId: req.tenantId, driverId: { $in: driverIds } }).lean(),
  ]);

  const enriched = drivers.map((d) => ({
    ...d,
    vehicles: vehicles.filter((v) => v.driverId.toString() === d._id.toString()),
    rfidCards: rfids.filter((r) => r.driverId?.toString() === d._id.toString()),
    wallet: wallets.find((w) => w.driverId?.toString() === d._id.toString()) || null,
  }));

  return ApiResponse.paginated(res, enriched, total, page, limit);
});

export const createDriver = asyncHandler(async (req, res) => {
  const driver = await Driver.create({
    ...req.body,
    organizationId: req.tenantId,
    driverCode: req.body.driverCode || `DRV-${Date.now().toString(36).toUpperCase()}`,
  });

  await Wallet.create({
    organizationId: req.tenantId,
    driverId: driver._id,
    balance: req.body.initialWalletBalance ?? 500,
    currency: req.organization?.defaultCurrency || 'INR',
  });

  return ApiResponse.success(res, driver, 'Driver created', 201);
});

export const updateDriver = asyncHandler(async (req, res) => {
  const driver = await Driver.findOneAndUpdate(
    { _id: req.params.id, organizationId: req.tenantId },
    req.body,
    { new: true }
  );
  if (!driver) throw new ApiError(404, 'Driver not found');
  return ApiResponse.success(res, driver, 'Driver updated');
});

export const deleteDriver = asyncHandler(async (req, res) => {
  const deleted = await Driver.findOneAndDelete({ _id: req.params.id, organizationId: req.tenantId });
  if (!deleted) throw new ApiError(404, 'Driver not found');
  return ApiResponse.success(res, null, 'Driver removed');
});

/* ===================== FLEETS ===================== */
export const listFleets = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { organizationId: req.tenantId };
  if (req.fleetScopeId) filter._id = req.fleetScopeId;
  if (req.query.status) filter.status = req.query.status;

  const searchFilter = buildSearchFilter(req.query.search, ['name', 'code', 'companyName']);
  if (searchFilter) Object.assign(filter, searchFilter);

  const [fleets, total] = await Promise.all([
    Fleet.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Fleet.countDocuments(filter),
  ]);

  const fleetIds = fleets.map((f) => f._id);
  const [drivers, vehicles, sessionAgg] = await Promise.all([
    Driver.find({ organizationId: req.tenantId, fleetId: { $in: fleetIds } }).select('fleetId').lean(),
    Vehicle.find({ organizationId: req.tenantId, fleetId: { $in: fleetIds } }).select('fleetId').lean(),
    ChargingSession.aggregate([
      { $match: { organizationId: req.tenantId, fleetId: { $in: fleetIds }, status: 'Completed' } },
      {
        $group: {
          _id: '$fleetId',
          totalEnergyKwh: { $sum: '$energyConsumedKwh' },
          totalSpend: { $sum: '$costBreakdown.totalAmount' },
          totalSessions: { $sum: 1 },
        },
      },
    ]),
  ]);

  const enriched = fleets.map((f) => {
    const stats = sessionAgg.find((s) => s._id.toString() === f._id.toString()) || {
      totalEnergyKwh: 0,
      totalSpend: 0,
      totalSessions: 0,
    };
    return {
      ...f,
      driverCount: drivers.filter((d) => d.fleetId?.toString() === f._id.toString()).length,
      vehicleCount: vehicles.filter((v) => v.fleetId?.toString() === f._id.toString()).length,
      analytics: {
        totalEnergyKwh: Math.round(stats.totalEnergyKwh * 100) / 100,
        totalSpend: Math.round(stats.totalSpend * 100) / 100,
        totalSessions: stats.totalSessions,
      },
    };
  });

  return ApiResponse.paginated(res, enriched, total, page, limit);
});

export const createFleet = asyncHandler(async (req, res) => {
  const fleet = await Fleet.create({ ...req.body, organizationId: req.tenantId });
  await Wallet.create({
    organizationId: req.tenantId,
    fleetId: fleet._id,
    balance: 25000,
    currency: req.organization?.defaultCurrency || 'INR',
  });
  return ApiResponse.success(res, fleet, 'Fleet created', 201);
});

export const updateFleet = asyncHandler(async (req, res) => {
  const fleet = await Fleet.findOneAndUpdate(
    { _id: req.params.id, organizationId: req.tenantId },
    req.body,
    { new: true }
  );
  if (!fleet) throw new ApiError(404, 'Fleet not found');
  return ApiResponse.success(res, fleet, 'Fleet updated');
});

/* ===================== VEHICLES & RFID ===================== */
export const listVehicles = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.tenantId };
  if (req.fleetScopeId) filter.fleetId = req.fleetScopeId;
  if (req.query.driverId) filter.driverId = req.query.driverId;
  if (req.query.fleetId) filter.fleetId = req.query.fleetId;
  const items = await Vehicle.find(filter)
    .populate('driverId', 'name driverCode')
    .populate('fleetId', 'name code')
    .sort({ createdAt: -1 })
    .lean();
  return ApiResponse.success(res, items);
});

export const createVehicle = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.create({ ...req.body, organizationId: req.tenantId });
  return ApiResponse.success(res, vehicle, 'Vehicle registered', 201);
});

export const listRfidCards = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.tenantId };
  if (req.fleetScopeId) filter.fleetId = req.fleetScopeId;
  if (req.query.driverId) filter.driverId = req.query.driverId;
  if (req.query.status) filter.status = req.query.status;
  const items = await RFIDCard.find(filter)
    .populate('driverId', 'name driverCode email')
    .populate('fleetId', 'name code')
    .sort({ createdAt: -1 })
    .lean();
  return ApiResponse.success(res, items);
});

export const createRfidCard = asyncHandler(async (req, res) => {
  const card = await RFIDCard.create({ ...req.body, organizationId: req.tenantId });
  return ApiResponse.success(res, card, 'RFID card issued', 201);
});

export const updateRfidCard = asyncHandler(async (req, res) => {
  const card = await RFIDCard.findOneAndUpdate(
    { _id: req.params.id, organizationId: req.tenantId },
    req.body,
    { new: true }
  );
  if (!card) throw new ApiError(404, 'RFID card not found');
  return ApiResponse.success(res, card, 'RFID card updated');
});
