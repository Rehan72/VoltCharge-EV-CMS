import {
  Charger,
  ChargingSession,
  Connector,
  Driver,
  EVSE,
  Fleet,
  Location,
  MaintenanceTicket,
  Organization,
  WalletTransaction,
} from '../models/index.js';
import { getCache } from '../config/redis.js';

export async function getDashboardOverview(organizationId: any, scope: any = {}) {
  const cacheKey = `dashboard:overview:${organizationId.toString()}:${scope.driverId || scope.fleetId || 'all'}`;
  const cache = getCache();
  const cached = await cache.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const locMatch: any = { organizationId };
  if (scope.locationIds?.length) locMatch._id = { $in: scope.locationIds };

  const infraMatch: any = { organizationId };
  if (scope.locationIds?.length) infraMatch.locationId = { $in: scope.locationIds };

  const sessionMatch: any = { organizationId };
  if (scope.locationIds?.length) sessionMatch.locationId = { $in: scope.locationIds };
  if (scope.fleetId) sessionMatch.fleetId = scope.fleetId;
  if (scope.driverId) sessionMatch.driverId = scope.driverId;

  const [
    totalOrganizations,
    totalLocations,
    chargers,
    totalEvses,
    connectors,
    activeSessionsCount,
    sessionTotalsAgg,
    recentSessions,
    recentTransactions,
    recentIncidents,
  ] = await Promise.all([
    Organization.countDocuments({}),
    Location.countDocuments(locMatch),
    Charger.find(infraMatch)
      .select('status downtimeMinutes maxPowerKw name chargerId locationId lastHeartbeat isSimulated')
      .lean(),
    EVSE.countDocuments(infraMatch),
    Connector.find(infraMatch).select('status').lean(),
    ChargingSession.countDocuments({ ...sessionMatch, status: 'Active' }),
    ChargingSession.aggregate([
      { $match: { ...sessionMatch, status: 'Completed' } },
      {
        $group: {
          _id: null,
          totalEnergyDelivered: { $sum: '$energyConsumedKwh' },
          totalRevenue: { $sum: '$costBreakdown.totalAmount' },
          avgSessionCost: { $avg: '$costBreakdown.totalAmount' },
        },
      },
    ]),
    ChargingSession.find(sessionMatch)
      .sort({ startTime: -1 })
      .limit(6)
      .populate('locationId', 'name siteId city')
      .populate('chargerId', 'name chargerId chargerType')
      .populate('connectorId', 'portId standard')
      .populate('driverId', 'name driverCode')
      .lean(),
    WalletTransaction.find({ organizationId })
      .sort({ processedAt: -1 })
      .limit(6)
      .populate('driverId', 'name driverCode')
      .lean(),
    MaintenanceTicket.find(infraMatch).sort({ createdAt: -1 }).limit(5).lean(),
  ]);

  const totalChargers = chargers.length;
  const onlineChargers = chargers.filter((c) => c.status === 'Online').length;
  const offlineChargers = chargers.filter((c) => c.status === 'Offline').length;
  const faultedChargers = chargers.filter((c) => c.status === 'Faulted').length;
  const totalDowntimeMinutes = chargers.reduce((acc, c) => acc + (c.downtimeMinutes || 0), 0);

  const totalConnectors = connectors.length;
  const availablePorts = connectors.filter((c) => c.status === 'Available').length;
  const occupiedPorts = connectors.filter((c) =>
    ['Charging', 'Preparing', 'Suspended', 'Finishing', 'Reserved'].includes(c.status)
  ).length;
  const faultedPorts = connectors.filter((c) => c.status === 'Faulted').length;

  const totals = sessionTotalsAgg[0] || {
    totalEnergyDelivered: 0,
    totalRevenue: 0,
    avgSessionCost: 0,
  };

  const chargerUtilization =
    totalConnectors > 0
      ? Math.round((occupiedPorts / totalConnectors) * 1000) / 10
      : 0;

  const result = {
    kpis: {
      totalOrganizations,
      totalLocations,
      totalChargers,
      onlineChargers,
      offlineChargers,
      faultedChargers,
      totalEvses,
      totalConnectors,
      availablePorts,
      occupiedPorts,
      faultedPorts,
      activeSessions: activeSessionsCount,
      totalEnergyDelivered: Math.round((totals.totalEnergyDelivered || 0) * 100) / 100,
      totalRevenue: Math.round((totals.totalRevenue || 0) * 100) / 100,
      avgSessionCost: Math.round((totals.avgSessionCost || 0) * 100) / 100,
      chargerUtilization,
      totalDowntimeMinutes,
      openMaintenanceTickets: recentIncidents.filter((t) => ['Open', 'InProgress'].includes(t.status)).length,
    },
    liveStations: chargers.slice(0, 8),
    recentSessions,
    recentTransactions,
    recentIncidents,
  };

  await cache.set(cacheKey, JSON.stringify(result), 'EX', 10);
  return result;
}

export async function getAnalyticsReport(organizationId: any, { period = 'daily', days = 30 } = {}) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const dateFormats: Record<string, string> = {
    daily: '%Y-%m-%d',
    weekly: '%Y-W%V',
    monthly: '%Y-%m',
    yearly: '%Y',
  };
  const fmt = dateFormats[period] || dateFormats.daily;

  const [timeSeries, locationStats, fleetStats, driverStats, totalDrivers, totalFleets] = await Promise.all([
    ChargingSession.aggregate([
      { $match: { organizationId, startTime: { $gte: since }, status: { $in: ['Completed', 'Active'] } } },
      {
        $group: {
          _id: { $dateToString: { format: fmt, date: '$startTime' } },
          energyKwh: { $sum: '$energyConsumedKwh' },
          revenue: { $sum: '$costBreakdown.totalAmount' },
          sessions: { $sum: 1 },
          avgDurationMin: { $avg: '$durationMinutes' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    ChargingSession.aggregate([
      { $match: { organizationId, status: { $in: ['Completed', 'Active'] } } },
      {
        $group: {
          _id: '$locationId',
          energyKwh: { $sum: '$energyConsumedKwh' },
          revenue: { $sum: '$costBreakdown.totalAmount' },
          sessions: { $sum: 1 },
        },
      },
      { $lookup: { from: 'locations', localField: '_id', foreignField: '_id', as: 'location' } },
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
      { $match: { organizationId, fleetId: { $ne: null }, status: { $in: ['Completed', 'Active'] } } },
      {
        $group: {
          _id: '$fleetId',
          energyKwh: { $sum: '$energyConsumedKwh' },
          revenue: { $sum: '$costBreakdown.totalAmount' },
          sessions: { $sum: 1 },
        },
      },
      { $lookup: { from: 'fleets', localField: '_id', foreignField: '_id', as: 'fleet' } },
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
      { $match: { organizationId, status: { $in: ['Completed', 'Active'] } } },
      {
        $group: {
          _id: '$driverId',
          energyKwh: { $sum: '$energyConsumedKwh' },
          spent: { $sum: '$costBreakdown.totalAmount' },
          sessions: { $sum: 1 },
        },
      },
      { $lookup: { from: 'drivers', localField: '_id', foreignField: '_id', as: 'driver' } },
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
    Driver.countDocuments({ organizationId }),
    Fleet.countDocuments({ organizationId }),
  ]);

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
