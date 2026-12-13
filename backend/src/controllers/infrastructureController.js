import {
  Charger,
  ChargingSession,
  Connector,
  EVSE,
  Location,
  Reservation,
  Site,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildSearchFilter, parsePagination, parseSort } from '../utils/queryHelpers.js';
import { ocppAdapter } from '../services/ocppAdapter.js';
import { emitChargerStatus, emitConnectorStatus } from '../services/socketService.js';
import { recordAudit } from '../services/auditService.js';

const MAP_LOCATION_LIMIT = 5000;

function addLocationScope(filter, req, requestedLocationId) {
  if (req.locationScopeIds) {
    const allowedIds = req.locationScopeIds.map((id) => id.toString());
    filter.locationId = {
      $in: requestedLocationId
        ? allowedIds.filter((id) => id === requestedLocationId.toString())
        : allowedIds,
    };
  } else if (requestedLocationId) {
    filter.locationId = requestedLocationId;
  }
}

function locationByIdFilter(req, locationId) {
  const filter = { _id: locationId, organizationId: req.tenantId };
  if (req.locationScopeIds) {
    filter._id = { $eq: locationId, $in: req.locationScopeIds };
  }
  return filter;
}

function infrastructureByIdFilter(req, recordId) {
  const filter = { _id: recordId, organizationId: req.tenantId };
  if (req.locationScopeIds) filter.locationId = { $in: req.locationScopeIds };
  return filter;
}

function assertLocationAccess(req, location) {
  if (
    req.locationScopeIds &&
    !req.locationScopeIds.some((id) => id.toString() === location._id.toString())
  ) {
    throw new ApiError(403, 'You are not assigned to manage this location');
  }
}

/* ===================== LOCATIONS ===================== */
export const listLocations = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, { createdAt: -1 }, ['name', 'city', 'status', 'createdAt']);

  const filter = { organizationId: req.tenantId };
  if (req.locationScopeIds) filter._id = { $in: req.locationScopeIds };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.accessType) filter.accessType = req.query.accessType;

  const searchConditions = [];
  const cityFilter = buildSearchFilter(req.query.city, ['city']);
  if (cityFilter) searchConditions.push(cityFilter);
  const searchFilter = buildSearchFilter(req.query.search, ['name', 'siteId', 'city', 'address', 'postalCode']);
  if (searchFilter) searchConditions.push(searchFilter);
  if (searchConditions.length === 1) Object.assign(filter, searchConditions[0]);
  if (searchConditions.length > 1) filter.$and = searchConditions;

  const [locations, total] = await Promise.all([
    Location.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Location.countDocuments(filter),
  ]);

  // Attach charger and port counts per location
  const locationIds = locations.map((l) => l._id);
  const [chargers, connectors] = await Promise.all([
    Charger.find({ organizationId: req.tenantId, locationId: { $in: locationIds } })
      .select('locationId status maxPowerKw chargerType')
      .lean(),
    Connector.find({ organizationId: req.tenantId, locationId: { $in: locationIds } })
      .select('locationId status standard maxPowerKw')
      .lean(),
  ]);

  const enriched = locations.map((loc) => {
    const locChargers = chargers.filter((c) => c.locationId.toString() === loc._id.toString());
    const locConns = connectors.filter((c) => c.locationId.toString() === loc._id.toString());
    return {
      ...loc,
      stats: {
        totalChargers: locChargers.length,
        onlineChargers: locChargers.filter((c) => c.status === 'Online').length,
        totalPorts: locConns.length,
        availablePorts: locConns.filter((c) => c.status === 'Available').length,
        occupiedPorts: locConns.filter((c) => ['Charging', 'Preparing', 'Reserved'].includes(c.status)).length,
        offlinePorts: locConns.filter((c) => c.status === 'Unavailable').length,
        faultedPorts: locConns.filter((c) => c.status === 'Faulted').length,
        maxPowerKw: locChargers.reduce((max, c) => Math.max(max, c.maxPowerKw || 0), 0),
        connectorStandards: Array.from(new Set(locConns.map((c) => c.standard))),
      },
    };
  });

  return ApiResponse.paginated(res, enriched, total, page, limit);
});

export const listMapLocations = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.tenantId };
  if (req.locationScopeIds) filter._id = { $in: req.locationScopeIds };
  if (req.query.status) filter.status = req.query.status;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  if (search.length > 100) throw new ApiError(422, 'Map search must be 100 characters or fewer');
  const searchFilter = buildSearchFilter(search, ['name', 'siteId', 'city', 'address', 'postalCode']);
  const query = searchFilter ? { $and: [filter, searchFilter] } : filter;

  const [locations, total] = await Promise.all([
    Location.find(query)
      .select('siteId name country state city postalCode address latitude longitude accessType status operatorName')
      .sort({ name: 1, _id: 1 })
      .limit(MAP_LOCATION_LIMIT + 1)
      .lean(),
    Location.countDocuments(query),
  ]);
  const truncated = locations.length > MAP_LOCATION_LIMIT;
  const mapLocations = locations.slice(0, MAP_LOCATION_LIMIT);
  const locationIds = mapLocations.map((location) => location._id);
  const [chargerStats, connectorStats] = locationIds.length
    ? await Promise.all([
        Charger.aggregate([
          { $match: { organizationId: req.tenantId, locationId: { $in: locationIds } } },
          {
            $group: {
              _id: '$locationId',
              totalChargers: { $sum: 1 },
              onlineChargers: { $sum: { $cond: [{ $eq: ['$status', 'Online'] }, 1, 0] } },
              offlineChargers: { $sum: { $cond: [{ $eq: ['$status', 'Offline'] }, 1, 0] } },
              faultedChargers: { $sum: { $cond: [{ $eq: ['$status', 'Faulted'] }, 1, 0] } },
              maxPowerKw: { $max: '$maxPowerKw' },
              latestHeartbeatAt: { $max: '$lastHeartbeat' },
            },
          },
        ]),
        Connector.aggregate([
          { $match: { organizationId: req.tenantId, locationId: { $in: locationIds } } },
          {
            $group: {
              _id: '$locationId',
              totalPorts: { $sum: 1 },
              availablePorts: { $sum: { $cond: [{ $eq: ['$status', 'Available'] }, 1, 0] } },
              occupiedPorts: { $sum: { $cond: [{ $in: ['$status', ['Preparing', 'Charging', 'Suspended', 'Finishing', 'Reserved']] }, 1, 0] } },
              offlinePorts: { $sum: { $cond: [{ $eq: ['$status', 'Unavailable'] }, 1, 0] } },
              faultedPorts: { $sum: { $cond: [{ $eq: ['$status', 'Faulted'] }, 1, 0] } },
              connectorStandards: { $addToSet: '$standard' },
            },
          },
        ]),
      ])
    : [[], []];
  const chargersByLocation = new Map(chargerStats.map((item) => [item._id.toString(), item]));
  const connectorsByLocation = new Map(connectorStats.map((item) => [item._id.toString(), item]));
  const items = mapLocations.map((location) => {
    const chargers = chargersByLocation.get(location._id.toString()) || {};
    const connectors = connectorsByLocation.get(location._id.toString()) || {};
    const totalPorts = connectors.totalPorts || 0;
    const classifiedPorts =
      (connectors.availablePorts || 0) +
      (connectors.occupiedPorts || 0) +
      (connectors.offlinePorts || 0) +
      (connectors.faultedPorts || 0);
    return {
      ...location,
      stats: {
        totalChargers: chargers.totalChargers || 0,
        onlineChargers: chargers.onlineChargers || 0,
        offlineChargers: chargers.offlineChargers || 0,
        faultedChargers: chargers.faultedChargers || 0,
        latestHeartbeatAt: chargers.latestHeartbeatAt || null,
        totalPorts,
        availablePorts: connectors.availablePorts || 0,
        occupiedPorts: connectors.occupiedPorts || 0,
        offlinePorts: connectors.offlinePorts || 0,
        faultedPorts: connectors.faultedPorts || 0,
        unclassifiedPorts: Math.max(0, totalPorts - classifiedPorts),
        maxPowerKw: chargers.maxPowerKw || 0,
        connectorStandards: (connectors.connectorStandards || []).filter(Boolean),
      },
    };
  });
  const heartbeatIntervalSec = Math.max(
    30,
    req.organization?.ocppConfig?.heartbeatIntervalSec || 60
  );

  return ApiResponse.success(res, {
    items,
    total,
    limit: MAP_LOCATION_LIMIT,
    truncated,
    staleAfterSec: heartbeatIntervalSec * 3,
    synchronizedAt: new Date().toISOString(),
  });
});

export const getLocation = asyncHandler(async (req, res) => {
  const location = await Location.findOne(locationByIdFilter(req, req.params.id)).lean();
  if (!location) throw new ApiError(404, 'Location not found');

  const [sites, chargers, evses, connectors] = await Promise.all([
    Site.find({ organizationId: req.tenantId, locationId: location._id }).lean(),
    Charger.find({ organizationId: req.tenantId, locationId: location._id }).lean(),
    EVSE.find({ organizationId: req.tenantId, locationId: location._id }).lean(),
    Connector.find({ organizationId: req.tenantId, locationId: location._id }).lean(),
  ]);

  return ApiResponse.success(res, { ...location, sites, chargers, evses, connectors });
});

export const createLocation = asyncHandler(async (req, res) => {
  if (req.locationScopeIds) {
    throw new ApiError(403, 'Site Managers cannot create locations outside their assignments');
  }

  const location = await Location.create({
    ...req.body,
    organizationId: req.tenantId,
  });

  await Site.create({
    organizationId: req.tenantId,
    locationId: location._id,
    siteCode: `${location.siteId}-Z1`,
    name: `${location.name} - Main Zone`,
    parkingCapacity: location.parkingCapacity,
    electricalPanelLimitKw: location.gridCapacityKw,
    accessType: location.accessType,
    status: location.status,
  });

  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'LOCATION_CREATED',
    resourceType: 'Location',
    resourceId: location._id,
    details: { name: location.name, siteId: location.siteId },
  });

  return ApiResponse.success(res, location, 'Location created', 201);
});

export const updateLocation = asyncHandler(async (req, res) => {
  const location = await Location.findOne(locationByIdFilter(req, req.params.id));
  if (!location) throw new ApiError(404, 'Location not found');

  Object.assign(location, req.body);
  await location.save();
  await Site.updateMany(
    { organizationId: req.tenantId, locationId: location._id },
    {
      $set: {
        parkingCapacity: location.parkingCapacity,
        electricalPanelLimitKw: location.gridCapacityKw,
        accessType: location.accessType,
        status: location.status,
      },
    }
  );

  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'LOCATION_UPDATED',
    resourceType: 'Location',
    resourceId: location._id,
    details: { siteId: location.siteId },
  });

  return ApiResponse.success(res, location, 'Location updated');
});

export const deleteLocation = asyncHandler(async (req, res) => {
  const location = await Location.findOne(locationByIdFilter(req, req.params.id));
  if (!location) throw new ApiError(404, 'Location not found');

  const [chargerCount, evseCount, connectorCount] = await Promise.all([
    Charger.countDocuments({
      organizationId: req.tenantId,
      locationId: location._id,
    }),
    EVSE.countDocuments({ organizationId: req.tenantId, locationId: location._id }),
    Connector.countDocuments({ organizationId: req.tenantId, locationId: location._id }),
  ]);
  if (chargerCount > 0 || evseCount > 0 || connectorCount > 0) {
    throw new ApiError(409, 'Cannot delete a location while chargers, EVSEs, or connectors are attached');
  }

  const deleted = await Location.findOneAndDelete({ _id: location._id, organizationId: req.tenantId });
  if (!deleted) throw new ApiError(404, 'Location not found');
  await Site.deleteMany({ organizationId: req.tenantId, locationId: location._id });

  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'LOCATION_DELETED',
    resourceType: 'Location',
    resourceId: location._id,
  });

  return ApiResponse.success(res, null, 'Location deleted');
});

/* ===================== CHARGERS ===================== */
export const listChargers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, { createdAt: -1 }, ['name', 'chargerId', 'maxPowerKw', 'status', 'createdAt']);

  const filter = { organizationId: req.tenantId };
  addLocationScope(filter, req, req.query.locationId);
  if (req.query.status) filter.status = req.query.status;
  if (req.query.chargerType) filter.chargerType = req.query.chargerType;

  const searchFilter = buildSearchFilter(req.query.search, ['name', 'chargerId', 'serialNumber', 'manufacturer', 'model']);
  if (searchFilter) Object.assign(filter, searchFilter);

  const [chargers, total] = await Promise.all([
    Charger.find(filter)
      .populate('locationId', 'name siteId city address')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Charger.countDocuments(filter),
  ]);

  const chargerIds = chargers.map((c) => c._id);
  const [evses, connectors] = await Promise.all([
    EVSE.find({ organizationId: req.tenantId, chargerId: { $in: chargerIds } }).lean(),
    Connector.find({ organizationId: req.tenantId, chargerId: { $in: chargerIds } }).lean(),
  ]);

  const enriched = chargers.map((ch) => ({
    ...ch,
    evses: evses.filter((e) => e.chargerId.toString() === ch._id.toString()),
    connectors: connectors.filter((cn) => cn.chargerId.toString() === ch._id.toString()),
    ocppCapabilities: ocppAdapter.getCapabilities(ch),
  }));

  return ApiResponse.paginated(res, enriched, total, page, limit);
});

export const getCharger = asyncHandler(async (req, res) => {
  const charger = await Charger.findOne(infrastructureByIdFilter(req, req.params.id))
    .populate('locationId', 'name siteId city address latitude longitude')
    .lean();
  if (!charger) throw new ApiError(404, 'Charger not found');

  const [evses, connectors] = await Promise.all([
    EVSE.find({ organizationId: req.tenantId, chargerId: charger._id }).sort({ evseNumber: 1 }).lean(),
    Connector.find({ organizationId: req.tenantId, chargerId: charger._id }).sort({ connectorId: 1 }).lean(),
  ]);

  return ApiResponse.success(res, {
    ...charger,
    evses,
    connectors,
    ocppCapabilities: ocppAdapter.getCapabilities(charger),
  });
});

export const createCharger = asyncHandler(async (req, res) => {
  const { autoProvisionPorts = true, defaultConnectorStandard, ...payload } = req.body;

  const location = await Location.findOne({ _id: payload.locationId, organizationId: req.tenantId });
  if (!location) throw new ApiError(404, 'Location not found');
  assertLocationAccess(req, location);

  const site = payload.siteId
    ? await Site.findOne({
        _id: payload.siteId,
        organizationId: req.tenantId,
        locationId: location._id,
      })
    : await Site.findOne({ organizationId: req.tenantId, locationId: location._id }).sort({ createdAt: 1 });
  if (payload.siteId && !site) throw new ApiError(404, 'Site not found at this location');

  const charger = await Charger.create({
    ...payload,
    organizationId: req.tenantId,
    siteId: site?._id || null,
    status: 'Offline',
    lastHeartbeat: null,
  });

  if (autoProvisionPorts) {
    const standard =
      defaultConnectorStandard || (charger.chargerType === 'DC' ? 'CCS2' : 'Type 2');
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
        standard,
        powerType: charger.chargerType,
        maxPowerKw: charger.maxPowerKw,
        maxVoltage: charger.maxVoltage,
        maxCurrent: charger.maxCurrent,
        status: charger.status === 'Online' ? 'Available' : 'Unavailable',
      });
    }
  }

  emitChargerStatus(req.tenantId, charger);
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'CHARGER_CREATED',
    resourceType: 'Charger',
    resourceId: charger._id,
    details: { chargerId: charger.chargerId, maxPowerKw: charger.maxPowerKw },
  });

  return ApiResponse.success(res, charger, 'Charger created', 201);
});

export const updateCharger = asyncHandler(async (req, res) => {
  const charger = await Charger.findOne(infrastructureByIdFilter(req, req.params.id));
  if (!charger) throw new ApiError(404, 'Charger not found');

  const installationDate = req.body.installationDate ?? charger.installationDate;
  const warrantyDate = req.body.warrantyDate ?? charger.warrantyDate;
  if (
    installationDate &&
    warrantyDate &&
    new Date(warrantyDate) < new Date(installationDate)
  ) {
    throw new ApiError(422, 'Warranty date cannot be before installation date');
  }

  Object.assign(charger, req.body);
  await charger.save();
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'CHARGER_UPDATED',
    resourceType: 'Charger',
    resourceId: charger._id,
  });

  return ApiResponse.success(res, charger, 'Charger updated');
});

export const deleteCharger = asyncHandler(async (req, res) => {
  const charger = await Charger.findOne(infrastructureByIdFilter(req, req.params.id));
  if (!charger) throw new ApiError(404, 'Charger not found');

  const [activeSession, activeReservation] = await Promise.all([
    ChargingSession.exists({
      organizationId: req.tenantId,
      chargerId: charger._id,
      status: { $in: ['Preparing', 'Active', 'Suspended'] },
    }),
    Reservation.exists({
      organizationId: req.tenantId,
      chargerId: charger._id,
      status: { $in: ['Confirmed', 'Active'] },
    }),
  ]);
  if (activeSession || activeReservation) {
    throw new ApiError(409, 'Cannot delete a charger with active sessions or reservations');
  }

  await Charger.deleteOne({ _id: charger._id, organizationId: req.tenantId });

  await Promise.all([
    EVSE.deleteMany({ organizationId: req.tenantId, chargerId: charger._id }),
    Connector.deleteMany({ organizationId: req.tenantId, chargerId: charger._id }),
  ]);

  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'CHARGER_DELETED',
    resourceType: 'Charger',
    resourceId: charger._id,
  });

  return ApiResponse.success(res, null, 'Charger and associated EVSEs/Connectors deleted');
});

export const remoteChargerAction = asyncHandler(async (req, res) => {
  const { action, status } = req.body;
  const charger = await Charger.findOne(infrastructureByIdFilter(req, req.params.id));
  if (!charger) throw new ApiError(404, 'Charger not found');

  if (action === 'ChangeAvailability') {
    const activeSession = await ChargingSession.exists({
      organizationId: req.tenantId,
      chargerId: charger._id,
      status: { $in: ['Preparing', 'Active', 'Suspended'] },
    });
    if (activeSession && status !== 'Online') {
      throw new ApiError(409, 'Cannot make a charger unavailable while it has an active session');
    }
  }

  const commandResult = await ocppAdapter.sendRemoteCommand(charger, action, { status });
  if (action === 'ChangeAvailability') {
    charger.status = status;
    await charger.save();
    const connStatus = status === 'Online' ? 'Available' : 'Unavailable';
    const evseStatus =
      status === 'Online' ? 'Available' : status === 'Maintenance' ? 'Maintenance' : 'Unavailable';
    await Connector.updateMany(
      {
        organizationId: req.tenantId,
        chargerId: charger._id,
        currentSessionId: null,
        status: { $nin: ['Charging', 'Preparing', 'Suspended', 'Finishing', 'Reserved'] },
      },
      { status: connStatus, lastStatusUpdate: new Date() }
    );
    await EVSE.updateMany(
      { organizationId: req.tenantId, chargerId: charger._id, status: { $ne: 'Occupied' } },
      { status: evseStatus }
    );
  }

  emitChargerStatus(req.tenantId, charger);
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: `CHARGER_${(action || 'REMOTE').toUpperCase()}`,
    resourceType: 'Charger',
    resourceId: charger._id,
    details: commandResult,
  });

  return ApiResponse.success(res, { charger, commandResult }, 'Remote command processed');
});

/* ===================== EVSE & CONNECTORS ===================== */
export const listEvses = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.tenantId };
  if (req.query.chargerId) filter.chargerId = req.query.chargerId;
  addLocationScope(filter, req, req.query.locationId);
  if (req.query.status) filter.status = req.query.status;
  const evses = await EVSE.find(filter)
    .populate('chargerId', 'name chargerId')
    .sort({ evseNumber: 1 })
    .lean();
  return ApiResponse.success(res, evses);
});

export const createEvse = asyncHandler(async (req, res) => {
  const [location, charger] = await Promise.all([
    Location.findOne({ _id: req.body.locationId, organizationId: req.tenantId }),
    Charger.findOne({
      _id: req.body.chargerId,
      organizationId: req.tenantId,
      locationId: req.body.locationId,
    }),
  ]);
  if (!location || !charger) throw new ApiError(404, 'Location or charger not found');
  assertLocationAccess(req, location);
  if (req.body.evseNumber > charger.portCount) {
    throw new ApiError(422, 'EVSE number cannot exceed the charger port count');
  }
  if (req.body.maxPowerKw > charger.maxPowerKw) {
    throw new ApiError(422, 'EVSE power cannot exceed its charger rating');
  }
  if (req.body.status === 'Available' && charger.status !== 'Online') {
    throw new ApiError(409, 'An EVSE cannot be made available while its charger is offline');
  }

  const evse = await EVSE.create({
    ...req.body,
    organizationId: req.tenantId,
    status: req.body.status || (charger.status === 'Online' ? 'Available' : 'Unavailable'),
  });
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'EVSE_CREATED',
    resourceType: 'EVSE',
    resourceId: evse._id,
    details: { evseId: evse.evseId, chargerId: charger.chargerId },
  });
  return ApiResponse.success(res, evse, 'EVSE created', 201);
});

export const listConnectors = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.tenantId };
  if (req.query.chargerId) filter.chargerId = req.query.chargerId;
  addLocationScope(filter, req, req.query.locationId);
  if (req.query.status) filter.status = req.query.status;
  if (req.query.standard) filter.standard = req.query.standard;

  const connectors = await Connector.find(filter)
    .populate('locationId', 'name siteId city')
    .populate('chargerId', 'name chargerId status chargerType')
    .populate('evseId', 'evseId evseNumber')
    .sort({ portId: 1 })
    .lean();
  return ApiResponse.success(res, connectors);
});

export const createConnector = asyncHandler(async (req, res) => {
  const [location, charger, evse] = await Promise.all([
    Location.findOne({ _id: req.body.locationId, organizationId: req.tenantId }),
    Charger.findOne({
      _id: req.body.chargerId,
      organizationId: req.tenantId,
      locationId: req.body.locationId,
    }),
    EVSE.findOne({
      _id: req.body.evseId,
      organizationId: req.tenantId,
      locationId: req.body.locationId,
      chargerId: req.body.chargerId,
    }),
  ]);
  if (!location || !charger || !evse) {
    throw new ApiError(404, 'Location, charger, and EVSE must exist in the same organization and hierarchy');
  }
  assertLocationAccess(req, location);
  if (charger.chargerType !== req.body.powerType) {
    throw new ApiError(422, 'Connector power type must match its charger type');
  }
  if (req.body.status === 'Available' && charger.status !== 'Online') {
    throw new ApiError(409, 'A connector cannot be made available while its charger is offline');
  }
  if (
    req.body.connectorId > charger.portCount ||
    req.body.maxPowerKw > charger.maxPowerKw ||
    req.body.maxPowerKw > evse.maxPowerKw ||
    req.body.maxVoltage > charger.maxVoltage ||
    req.body.maxCurrent > charger.maxCurrent
  ) {
    throw new ApiError(422, 'Connector ratings must not exceed the associated EVSE and charger ratings');
  }

  const connector = await Connector.create({
    ...req.body,
    organizationId: req.tenantId,
    status: req.body.status || (charger.status === 'Online' ? 'Available' : 'Unavailable'),
  });
  emitConnectorStatus(req.tenantId, connector);
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'CONNECTOR_CREATED',
    resourceType: 'Connector',
    resourceId: connector._id,
    details: { portId: connector.portId, chargerId: charger.chargerId },
  });
  return ApiResponse.success(res, connector, 'Connector created', 201);
});

export const updateConnectorStatus = asyncHandler(async (req, res) => {
  const connector = await Connector.findOne(infrastructureByIdFilter(req, req.params.id));
  if (!connector) throw new ApiError(404, 'Connector not found');

  const { status, errorCode = null, faultDescription = null } = req.body;
  if (connector.currentSessionId) {
    throw new ApiError(409, 'Cannot change connector status while it is assigned to a charging session');
  }
  const charger = await Charger.findOne({
    _id: connector.chargerId,
    organizationId: req.tenantId,
  });
  if (!charger) throw new ApiError(404, 'Parent charger not found');
  if (status === 'Available' && charger.status !== 'Online') {
    throw new ApiError(409, 'A connector cannot be made available while its charger is offline');
  }

  connector.status = status;
  connector.errorCode = errorCode;
  connector.faultDescription = faultDescription;
  connector.lastStatusUpdate = new Date();
  await connector.save();

  emitConnectorStatus(req.tenantId, connector);
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'CONNECTOR_STATUS_UPDATED',
    resourceType: 'Connector',
    resourceId: connector._id,
    details: { status, errorCode },
  });
  return ApiResponse.success(res, connector, 'Connector status updated');
});
