import { Router } from 'express';
import {
  Charger,
  ChargerConnection,
  ChargerEvent,
  Connector,
  EVSE,
  Location,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildSearchFilter, parsePagination, parseSort } from '../../utils/queryHelpers.js';
import { authenticate, enforceTenant, requirePermission, validate } from '../../middleware/index.js';
import { PERMISSIONS } from '../../constants/roles.js';
import { locationValidator } from '@voltcharge/shared-validators';
import { dispatchOcppCommandToGateway } from '../../services/sessionService.js';
import { emitChargerStatus, emitConnectorStatus } from '../../services/socketService.js';
import { recordAudit } from '../../services/auditService.js';

export const infrastructureRouter = Router();
infrastructureRouter.use(authenticate, enforceTenant);

/* ===================== LOCATIONS ===================== */
infrastructureRouter.get(
  '/locations',
  requirePermission(PERMISSIONS.LOCATIONS_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const sort = parseSort(req.query, { createdAt: -1 }, ['name', 'city', 'status', 'createdAt']);
    const filter: any = { organizationId: req.tenantId, deletedAt: null };
    if (req.locationScopeIds?.length) filter._id = { $in: req.locationScopeIds };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.accessType) filter.accessType = req.query.accessType;
    const searchFilter = buildSearchFilter(req.query.search, ['name', 'siteId', 'city', 'address', 'postalCode']);
    if (searchFilter) Object.assign(filter, searchFilter);

    const [locations, total] = await Promise.all([
      Location.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      Location.countDocuments(filter),
    ]);

    const ids = locations.map((l) => l._id);
    const [chargers, connectors] = await Promise.all([
      Charger.find({ organizationId: req.tenantId, locationId: { $in: ids }, deletedAt: null })
        .select('locationId status maxPowerKw chargerType')
        .lean(),
      Connector.find({ organizationId: req.tenantId, locationId: { $in: ids } })
        .select('locationId status standard maxPowerKw')
        .lean(),
    ]);

    const enriched = locations.map((loc) => {
      const lc = chargers.filter((c) => c.locationId.toString() === loc._id.toString());
      const lcn = connectors.filter((c) => c.locationId.toString() === loc._id.toString());
      return {
        ...loc,
        stats: {
          totalChargers: lc.length,
          onlineChargers: lc.filter((c) => c.status === 'Online').length,
          totalPorts: lcn.length,
          availablePorts: lcn.filter((c) => c.status === 'Available').length,
          occupiedPorts: lcn.filter((c) => ['Charging', 'Preparing', 'Reserved'].includes(c.status)).length,
          offlinePorts: lcn.filter((c) => c.status === 'Unavailable').length,
          faultedPorts: lcn.filter((c) => c.status === 'Faulted').length,
          maxPowerKw: lc.reduce((m, c) => Math.max(m, c.maxPowerKw || 0), 0),
          connectorStandards: Array.from(new Set(lcn.map((c) => c.standard))),
        },
      };
    });

    return ApiResponse.paginated(res, enriched, total, page, limit);
  })
);

infrastructureRouter.get(
  '/locations/:id',
  requirePermission(PERMISSIONS.LOCATIONS_VIEW),
  asyncHandler(async (req: any, res) => {
    const location = await Location.findOne({ _id: req.params.id, organizationId: req.tenantId, deletedAt: null }).lean();
    if (!location) throw new ApiError(404, 'Location not found');

    const [chargers, evses, connectors] = await Promise.all([
      Charger.find({ organizationId: req.tenantId, locationId: location._id, deletedAt: null }).lean(),
      EVSE.find({ organizationId: req.tenantId, locationId: location._id }).lean(),
      Connector.find({ organizationId: req.tenantId, locationId: location._id }).lean(),
    ]);
    return ApiResponse.success(res, { ...location, chargers, evses, connectors });
  })
);

infrastructureRouter.post(
  '/locations',
  requirePermission(PERMISSIONS.LOCATIONS_MANAGE),
  validate(locationValidator),
  asyncHandler(async (req: any, res) => {
    const loc = await Location.create({ ...req.body, organizationId: req.tenantId });
    await recordAudit({
      organizationId: req.tenantId,
      user: req.user,
      action: 'LOCATION_CREATED',
      resourceType: 'Location',
      resourceId: loc._id,
      details: { siteId: loc.siteId, name: loc.name },
    });
    return ApiResponse.success(res, loc, 'Location created', 201);
  })
);

infrastructureRouter.patch(
  '/locations/:id',
  requirePermission(PERMISSIONS.LOCATIONS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const loc = await Location.findOne({ _id: req.params.id, organizationId: req.tenantId, deletedAt: null });
    if (!loc) throw new ApiError(404, 'Location not found');
    Object.assign(loc, req.body);
    await loc.save();
    return ApiResponse.success(res, loc, 'Location updated');
  })
);

infrastructureRouter.delete(
  '/locations/:id',
  requirePermission(PERMISSIONS.LOCATIONS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const count = await Charger.countDocuments({ organizationId: req.tenantId, locationId: req.params.id, deletedAt: null });
    if (count > 0) throw new ApiError(400, 'Cannot archive/delete location with active chargers.');
    const loc = await Location.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.tenantId },
      { status: 'Archived', deletedAt: new Date() },
      { new: true }
    );
    if (!loc) throw new ApiError(404, 'Location not found');
    return ApiResponse.success(res, null, 'Location archived');
  })
);

/* ===================== CHARGERS, EVSEs, CONNECTORS ===================== */
infrastructureRouter.get(
  '/chargers',
  requirePermission(PERMISSIONS.CHARGERS_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const sort = parseSort(req.query, { createdAt: -1 }, ['name', 'chargerId', 'maxPowerKw', 'status']);
    const filter: any = { organizationId: req.tenantId, deletedAt: null };
    if (req.locationScopeIds?.length) filter.locationId = { $in: req.locationScopeIds };
    if (req.query.locationId) filter.locationId = req.query.locationId;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.chargerType) filter.chargerType = req.query.chargerType;
    const sf = buildSearchFilter(req.query.search, ['name', 'chargerId', 'serialNumber', 'manufacturer', 'chargerGroup']);
    if (sf) Object.assign(filter, sf);

    const [chargers, total] = await Promise.all([
      Charger.find(filter).populate('locationId', 'name siteId city address').sort(sort).skip(skip).limit(limit).lean(),
      Charger.countDocuments(filter),
    ]);

    const cIds = chargers.map((c) => c._id);
    const [evses, connectors, connections] = await Promise.all([
      EVSE.find({ organizationId: req.tenantId, chargerId: { $in: cIds } }).lean(),
      Connector.find({ organizationId: req.tenantId, chargerId: { $in: cIds } }).lean(),
      ChargerConnection.find({ organizationId: req.tenantId, chargerId: { $in: cIds } }).lean(),
    ]);

    const enriched = chargers.map((ch) => ({
      ...ch,
      evses: evses.filter((e) => e.chargerId.toString() === ch._id.toString()),
      connectors: connectors.filter((cn) => cn.chargerId.toString() === ch._id.toString()),
      connection: connections.find((cx) => cx.chargerId.toString() === ch._id.toString()) || null,
    }));

    return ApiResponse.paginated(res, enriched, total, page, limit);
  })
);

infrastructureRouter.get(
  '/chargers/:id',
  requirePermission(PERMISSIONS.CHARGERS_VIEW),
  asyncHandler(async (req: any, res) => {
    const charger = await Charger.findOne({ _id: req.params.id, organizationId: req.tenantId, deletedAt: null })
      .populate('locationId', 'name siteId city address latitude longitude')
      .lean();
    if (!charger) throw new ApiError(404, 'Charger not found');

    const [evses, connectors, events] = await Promise.all([
      EVSE.find({ organizationId: req.tenantId, chargerId: charger._id }).sort({ evseNumber: 1 }).lean(),
      Connector.find({ organizationId: req.tenantId, chargerId: charger._id }).sort({ connectorId: 1 }).lean(),
      ChargerEvent.find({ organizationId: req.tenantId, chargerCode: charger.chargerId }).sort({ createdAt: -1 }).limit(20).lean(),
    ]);

    return ApiResponse.success(res, { ...charger, evses, connectors, events });
  })
);

infrastructureRouter.post(
  '/chargers',
  requirePermission(PERMISSIONS.CHARGERS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const { autoProvisionPorts = true, defaultConnectorStandard, ...payload } = req.body;
    const loc = await Location.findOne({ _id: payload.locationId, organizationId: req.tenantId });
    if (!loc) throw new ApiError(404, 'Location not found');

    const charger = await Charger.create({ ...payload, organizationId: req.tenantId, lastHeartbeat: new Date() });

    if (autoProvisionPorts) {
      const std = defaultConnectorStandard || (charger.chargerType === 'DC' ? 'CCS2' : 'Type 2');
      for (let i = 1; i <= charger.portCount; i++) {
        const evse = await EVSE.create({
          organizationId: req.tenantId,
          locationId: charger.locationId,
          chargerId: charger._id,
          evseId: `${charger.chargerId}-E${i}`,
          evseNumber: i,
          maxPowerKw: charger.maxPowerKw,
          meterSerial: `MTR-${charger.chargerId}-${i}`,
          status: charger.status === 'Online' ? 'Available' : 'Unavailable',
        });

        await Connector.create({
          organizationId: req.tenantId,
          locationId: charger.locationId,
          chargerId: charger._id,
          evseId: evse._id,
          portId: `${charger.chargerId}-P${i}`,
          connectorId: i,
          qrCodePayload: `voltcharge://charge?charger=${charger.chargerId}&port=${charger.chargerId}-P${i}`,
          standard: std,
          powerType: charger.chargerType,
          maxPowerKw: charger.maxPowerKw,
          maxVoltage: charger.maxVoltage,
          maxCurrent: charger.maxCurrent,
          status: charger.status === 'Online' ? 'Available' : 'Unavailable',
        });
      }
    }

    emitChargerStatus(req.tenantId, charger);
    return ApiResponse.success(res, charger, 'Charger provisioned', 201);
  })
);

infrastructureRouter.patch(
  '/chargers/:id',
  requirePermission(PERMISSIONS.CHARGERS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const charger = await Charger.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.tenantId },
      req.body,
      { new: true }
    );
    if (!charger) throw new ApiError(404, 'Charger not found');
    emitChargerStatus(req.tenantId, charger);
    return ApiResponse.success(res, charger, 'Charger updated');
  })
);

infrastructureRouter.delete(
  '/chargers/:id',
  requirePermission(PERMISSIONS.CHARGERS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const charger = await Charger.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.tenantId },
      { deletedAt: new Date(), status: 'Offline' },
      { new: true }
    );
    if (!charger) throw new ApiError(404, 'Charger not found');
    return ApiResponse.success(res, null, 'Charger archived');
  })
);

infrastructureRouter.post(
  '/chargers/:id/remote',
  requirePermission(PERMISSIONS.CHARGERS_CONTROL),
  asyncHandler(async (req: any, res) => {
    const { action = 'Reset', status } = req.body;
    const charger = await Charger.findOne({ _id: req.params.id, organizationId: req.tenantId });
    if (!charger) throw new ApiError(404, 'Charger not found');

    const commandResult = await dispatchOcppCommandToGateway(charger, action, { status });

    if (action === 'Reset') {
      charger.lastHeartbeat = new Date();
      charger.status = 'Online';
      await charger.save();
    } else if (action === 'ChangeAvailability' && status) {
      charger.status = status;
      await charger.save();
      const connStatus = status === 'Online' ? 'Available' : 'Unavailable';
      await Connector.updateMany(
        { chargerId: charger._id, status: { $ne: 'Charging' } },
        { status: connStatus, lastStatusUpdate: new Date() }
      );
    }

    await ChargerEvent.create({
      organizationId: req.tenantId,
      chargerId: charger._id,
      chargerCode: charger.chargerId,
      ocppVersion: charger.ocppVersion,
      eventType: action,
      direction: 'Outbound',
      isSimulated: charger.isSimulated,
      origin: charger.isSimulated ? 'SIMULATOR' : 'HARDWARE_GATEWAY',
      payload: commandResult,
    });

    emitChargerStatus(req.tenantId, charger);
    await recordAudit({
      organizationId: req.tenantId,
      user: req.user,
      action: `CHARGER_${action.toUpperCase()}`,
      resourceType: 'Charger',
      resourceId: charger._id,
      details: commandResult,
    });

    return ApiResponse.success(res, { charger, commandResult }, 'Remote command logged');
  })
);

infrastructureRouter.get(
  '/evses',
  requirePermission(PERMISSIONS.CHARGERS_VIEW),
  asyncHandler(async (req: any, res) => {
    const filter: any = { organizationId: req.tenantId };
    if (req.query.chargerId) filter.chargerId = req.query.chargerId;
    const items = await EVSE.find(filter)
      .populate('locationId', 'name siteId')
      .populate('chargerId', 'name chargerId status')
      .sort({ evseId: 1 })
      .lean();
    return ApiResponse.success(res, items);
  })
);

infrastructureRouter.get(
  '/connectors',
  requirePermission(PERMISSIONS.CHARGERS_VIEW),
  asyncHandler(async (req: any, res) => {
    const filter: any = { organizationId: req.tenantId };
    if (req.query.chargerId) filter.chargerId = req.query.chargerId;
    if (req.query.locationId) filter.locationId = req.query.locationId;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.standard) filter.standard = req.query.standard;
    const items = await Connector.find(filter)
      .populate('locationId', 'name siteId city')
      .populate('chargerId', 'name chargerId status chargerType')
      .populate('evseId', 'evseId evseNumber')
      .sort({ portId: 1 })
      .lean();
    return ApiResponse.success(res, items);
  })
);

infrastructureRouter.get(
  '/connectors/qr-lookup',
  asyncHandler(async (req: any, res) => {
    const { code } = req.query;
    const connector = await Connector.findOne({
      organizationId: req.tenantId,
      $or: [{ portId: String(code || '').toUpperCase() }, { qrCodePayload: code }],
    })
      .populate('locationId', 'name address city')
      .populate('chargerId', 'name chargerId status maxPowerKw')
      .populate('evseId', 'evseId evseNumber')
      .lean();
    if (!connector) throw new ApiError(404, 'No connector matches this QR code');
    return ApiResponse.success(res, connector);
  })
);

infrastructureRouter.patch(
  '/connectors/:id/status',
  requirePermission(PERMISSIONS.CHARGERS_CONTROL),
  asyncHandler(async (req: any, res) => {
    const connector = await Connector.findOne({ _id: req.params.id, organizationId: req.tenantId });
    if (!connector) throw new ApiError(404, 'Connector not found');
    connector.status = req.body.status;
    connector.errorCode = req.body.errorCode || null;
    connector.faultDescription = req.body.faultDescription || null;
    connector.lastStatusUpdate = new Date();
    await connector.save();
    emitConnectorStatus(req.tenantId, connector);
    return ApiResponse.success(res, connector, 'Connector status updated');
  })
);

infrastructureRouter.get(
  '/charger-events',
  requirePermission(PERMISSIONS.CHARGERS_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const filter: any = { organizationId: req.tenantId };
    if (req.query.chargerCode) filter.chargerCode = String(req.query.chargerCode).toUpperCase();
    if (req.query.eventType) filter.eventType = req.query.eventType;
    const [items, total] = await Promise.all([
      ChargerEvent.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      ChargerEvent.countDocuments(filter),
    ]);
    return ApiResponse.paginated(res, items, total, page, limit);
  })
);
