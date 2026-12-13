import {
  Charger,
  ChargingSession,
  Connector,
  Driver,
  EVSE,
  Fleet,
  Location,
  MaintenanceTicket,
  Transaction,
} from '../models/index.js';

export async function getDashboardOverview(organizationId, scope = {}) {
  const locMatch = { organizationId };
  const infraMatch = { organizationId };
  let allowedLocationIds =
    scope.locationIds === undefined ? undefined : scope.locationIds.map((id) => id.toString());
  if (scope.locationId) {
    allowedLocationIds =
      allowedLocationIds === undefined
        ? [scope.locationId]
        : allowedLocationIds.filter((id) => id === scope.locationId);
  }
  if (allowedLocationIds !== undefined) {
    locMatch._id = { $in: allowedLocationIds };
    infraMatch.locationId = { $in: allowedLocationIds };
  }
  if (scope.chargerType) infraMatch.chargerType = scope.chargerType;

  const chargers = await Charger.find(infraMatch)
    .select('status downtimeMinutes maxPowerKw name chargerId locationId lastHeartbeat chargerType')
    .lean();
  const chargerIds = chargers.map((charger) => charger._id);
  if (scope.chargerType) {
    const chargerLocationIds = chargers.map((charger) => charger.locationId.toString());
    allowedLocationIds =
      allowedLocationIds === undefined
        ? chargerLocationIds
        : allowedLocationIds.filter((id) => chargerLocationIds.includes(id));
    locMatch._id = { $in: allowedLocationIds };
  }

  const infraChildMatch = { organizationId };
  if (allowedLocationIds !== undefined) infraChildMatch.locationId = { $in: allowedLocationIds };
  if (scope.chargerType) infraChildMatch.chargerId = { $in: chargerIds };

  const sessionMatch = { organizationId };
  if (allowedLocationIds !== undefined) sessionMatch.locationId = { $in: allowedLocationIds };
  if (scope.chargerType) sessionMatch.chargerId = { $in: chargerIds };
  if (scope.fleetId) sessionMatch.fleetId = scope.fleetId;
  if (scope.driverId) sessionMatch.driverId = scope.driverId;
  const filteredSessions = Boolean(scope.locationId || scope.chargerType || scope.dateRange);
  const transactionMatch = {
    organizationId,
    ...(scope.fleetId ? { fleetId: scope.fleetId } : {}),
    ...(scope.driverId ? { driverId: scope.driverId } : {}),
    ...(scope.dateRange ? { processedAt: scope.dateRange } : {}),
  };
  if (filteredSessions && scope.includeTransactions !== false) {
    const sessionIds = await ChargingSession.distinct('_id', {
      ...sessionMatch,
      ...(scope.dateRange ? { startTime: scope.dateRange } : {}),
    });
    transactionMatch.sessionId = { $in: sessionIds };
  }

  const [
    totalLocations,
    totalEvses,
    connectors,
    activeSessionsCount,
    sessionTotalsAgg,
    recentSessions,
    recentTransactions,
    openTicketsCount,
  ] = await Promise.all([
    Location.countDocuments(locMatch),
    EVSE.countDocuments(infraChildMatch),
    Connector.find(infraChildMatch).select('status').lean(),
    ChargingSession.countDocuments({ ...sessionMatch, status: 'Active' }),
    ChargingSession.aggregate([
      { $match: { ...sessionMatch, ...(scope.dateRange ? { startTime: scope.dateRange } : {}), status: 'Completed' } },
      {
        $group: {
          _id: null,
          totalEnergyDelivered: { $sum: '$energyConsumedKwh' },
          totalRevenue: { $sum: '$costBreakdown.totalAmount' },
          avgSessionCost: { $avg: '$costBreakdown.totalAmount' },
          completedSessions: { $sum: 1 },
        },
      },
    ]),
    ChargingSession.find({
      ...sessionMatch,
      ...(scope.dateRange ? { startTime: scope.dateRange } : {}),
    })
      .sort({ startTime: -1 })
      .limit(6)
      .populate('locationId', 'name siteId city')
      .populate('chargerId', 'name chargerId chargerType')
      .populate('connectorId', 'portId standard')
      .populate('driverId', 'name driverCode')
      .lean(),
    scope.includeTransactions === false
      ? Promise.resolve([])
      : Transaction.find(transactionMatch)
          .sort({ processedAt: -1 })
          .limit(6)
          .populate('driverId', 'name driverCode')
          .lean(),
    MaintenanceTicket.countDocuments({ ...infraChildMatch, status: { $in: ['Open', 'InProgress'] } }),
  ]);

  const totalChargers = chargers.length;
  const onlineChargers = chargers.filter((c) => c.status === 'Online').length;
  const offlineChargers = chargers.filter((c) => c.status === 'Offline').length;
  const faultedChargers = chargers.filter((c) => c.status === 'Faulted').length;
  const totalDowntimeMinutes = chargers.reduce((acc, c) => acc + (c.downtimeMinutes || 0), 0);

  const totalConnectors = connectors.length;
  const availablePorts = connectors.filter((c) => c.status === 'Available').length;
  const offlinePorts = connectors.filter((c) => c.status === 'Unavailable').length;
  const occupiedPorts = connectors.filter((c) =>
    ['Charging', 'Preparing', 'Suspended', 'Finishing', 'Reserved'].includes(c.status)
  ).length;
  const faultedPorts = connectors.filter((c) => c.status === 'Faulted').length;
  const unclassifiedPorts = Math.max(
    0,
    totalConnectors - availablePorts - offlinePorts - occupiedPorts - faultedPorts
  );

  const totals = sessionTotalsAgg[0] || {
    totalEnergyDelivered: 0,
    totalRevenue: 0,
    avgSessionCost: 0,
    completedSessions: 0,
  };

  const chargerUtilization =
    totalConnectors > 0
      ? Math.round(((occupiedPorts + Math.min(totalConnectors, activeSessionsCount)) / (totalConnectors * 2)) * 1000) / 10
      : 0;
  const lastHeartbeatAt = chargers.reduce((latest, charger) => {
    const heartbeat = charger.lastHeartbeat ? new Date(charger.lastHeartbeat) : null;
    return heartbeat && (!latest || heartbeat > latest) ? heartbeat : latest;
  }, null);
  const synchronizedAt = new Date();
  const heartbeatIntervalSec = Math.max(30, scope.heartbeatIntervalSec || 60);
  const staleAfterSec = heartbeatIntervalSec * 3;

  return {
    kpis: {
      totalLocations,
      totalChargers,
      onlineChargers,
      offlineChargers,
      faultedChargers,
      totalEvses,
      totalConnectors,
      availablePorts,
      offlinePorts,
      occupiedPorts,
      faultedPorts,
      unclassifiedPorts,
      activeSessions: activeSessionsCount,
      totalEnergyDelivered: Math.round((totals.totalEnergyDelivered || 0) * 100) / 100,
      totalRevenue: Math.round((totals.totalRevenue || 0) * 100) / 100,
      avgSessionCost: Math.round((totals.avgSessionCost || 0) * 100) / 100,
      chargerUtilization: Math.min(100, Math.max(chargerUtilization, totalConnectors > 0 ? Math.round((occupiedPorts / totalConnectors) * 1000) / 10 : 0)),
      totalDowntimeMinutes,
      openMaintenanceTickets: openTicketsCount,
    },
    monitoring: {
      synchronizedAt: synchronizedAt.toISOString(),
      lastHeartbeatAt: lastHeartbeatAt?.toISOString() || null,
      onlineChargers,
      staleAfterSec,
      isStale:
        totalChargers > 0 &&
        (!lastHeartbeatAt || synchronizedAt.getTime() - lastHeartbeatAt.getTime() > staleAfterSec * 1000),
    },
    liveStations: chargers.slice(0, 8),
    recentSessions,
    recentTransactions,
  };
}

export async function getAnalyticsReport(
  organizationId,
  {
    period = 'daily',
    days = 30,
    locationIds,
    locationId,
    chargerType,
    fleetId,
    driverId,
    dateRange,
    timezone = 'UTC',
  } = {}
) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  let allowedLocationIds =
    locationIds === undefined ? undefined : locationIds.map((id) => id.toString());
  if (locationId) {
    allowedLocationIds =
      allowedLocationIds === undefined
        ? [locationId]
        : allowedLocationIds.filter((id) => id === locationId);
  }
  const chargerFilter = { organizationId };
  if (chargerType) chargerFilter.chargerType = chargerType;
  if (allowedLocationIds !== undefined) chargerFilter.locationId = { $in: allowedLocationIds };
  const chargerIds = chargerType ? await Charger.distinct('_id', chargerFilter) : undefined;
  const sessionMatch = { organizationId, status: { $in: ['Completed', 'Active'] } };
  if (allowedLocationIds !== undefined) sessionMatch.locationId = { $in: allowedLocationIds };
  if (chargerIds) sessionMatch.chargerId = { $in: chargerIds };
  if (fleetId) sessionMatch.fleetId = fleetId;
  if (driverId) sessionMatch.driverId = driverId;
  sessionMatch.startTime = dateRange || { $gte: since };
  const fleetSessionMatch = {
    ...sessionMatch,
    fleetId: { $ne: null, ...(fleetId ? { $eq: fleetId } : {}) },
  };
  const dateFormats = {
    daily: '%Y-%m-%d',
    weekly: '%Y-W%V',
    monthly: '%Y-%m',
    yearly: '%Y',
  };
  const fmt = dateFormats[period] || dateFormats.daily;

  const [timeSeries, locationStats, fleetStats, driverStats] = await Promise.all([
    ChargingSession.aggregate([
      { $match: sessionMatch },
      {
        $group: {
          _id: { $dateToString: { format: fmt, date: '$startTime', timezone } },
          energyKwh: { $sum: '$energyConsumedKwh' },
          revenue: { $sum: '$costBreakdown.totalAmount' },
          sessions: { $sum: 1 },
          avgDurationMin: { $avg: '$durationMinutes' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    ChargingSession.aggregate([
      { $match: sessionMatch },
      {
        $group: {
          _id: '$locationId',
          energyKwh: { $sum: '$energyConsumedKwh' },
          revenue: { $sum: '$costBreakdown.totalAmount' },
          sessions: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: 'locations',
          localField: '_id',
          foreignField: '_id',
          as: 'location',
        },
      },
      { $unwind: { path: '$location', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          locationName: { $ifNull: ['$location.name', 'Unknown'] },
          city: { $ifNull: ['$location.city', '-'] },
          energyKwh: { $round: ['$energyKwh', 2] },
          revenue: { $round: ['$revenue', 2] },
          sessions: 1,
        },
      },
      { $sort: { revenue: -1 } },
    ]),
    ChargingSession.aggregate([
      { $match: fleetSessionMatch },
      {
        $group: {
          _id: '$fleetId',
          energyKwh: { $sum: '$energyConsumedKwh' },
          revenue: { $sum: '$costBreakdown.totalAmount' },
          sessions: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: 'fleets',
          localField: '_id',
          foreignField: '_id',
          as: 'fleet',
        },
      },
      { $unwind: { path: '$fleet', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          fleetName: { $ifNull: ['$fleet.name', 'Unassigned'] },
          code: { $ifNull: ['$fleet.code', '-'] },
          energyKwh: { $round: ['$energyKwh', 2] },
          revenue: { $round: ['$revenue', 2] },
          sessions: 1,
        },
      },
      { $sort: { energyKwh: -1 } },
    ]),
    ChargingSession.aggregate([
      { $match: sessionMatch },
      {
        $group: {
          _id: '$driverId',
          energyKwh: { $sum: '$energyConsumedKwh' },
          spent: { $sum: '$costBreakdown.totalAmount' },
          sessions: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: 'drivers',
          localField: '_id',
          foreignField: '_id',
          as: 'driver',
        },
      },
      { $unwind: { path: '$driver', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          driverName: { $ifNull: ['$driver.name', 'Unknown'] },
          driverCode: { $ifNull: ['$driver.driverCode', '-'] },
          energyKwh: { $round: ['$energyKwh', 2] },
          spent: { $round: ['$spent', 2] },
          sessions: 1,
        },
      },
      { $sort: { energyKwh: -1 } },
      { $limit: 10 },
    ]),
  ]);

  let totalDrivers;
  let totalFleets;
  if (locationIds !== undefined || fleetId || driverId) {
    const [driverIds, fleetIds] = await Promise.all([
      ChargingSession.distinct('driverId', sessionMatch),
      ChargingSession.distinct('fleetId', sessionMatch),
    ]);
    [totalDrivers, totalFleets] = await Promise.all([
      Driver.countDocuments({ organizationId, _id: { $in: driverIds.filter(Boolean) } }),
      Fleet.countDocuments({ organizationId, _id: { $in: fleetIds.filter(Boolean) } }),
    ]);
  } else {
    [totalDrivers, totalFleets] = await Promise.all([
      Driver.countDocuments({ organizationId }),
      Fleet.countDocuments({ organizationId }),
    ]);
  }

  return {
    period,
    timeSeries: timeSeries.map((pt) => ({
      label: pt._id,
      energyKwh: Math.round(pt.energyKwh * 100) / 100,
      revenue: Math.round(pt.revenue * 100) / 100,
      sessions: pt.sessions,
      avgDurationMin: Math.round((pt.avgDurationMin || 0) * 10) / 10,
    })),
    locationUtilization: locationStats,
    fleetAnalytics: fleetStats,
    topDrivers: driverStats,
    summary: { totalDrivers, totalFleets },
  };
}
