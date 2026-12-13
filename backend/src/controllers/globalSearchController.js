import {
  Charger,
  ChargingSession,
  Driver,
  Location,
  Transaction,
  User,
} from '../models/index.js';
import { PERMISSIONS, ROLES } from '../constants/roles.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { buildSearchFilter } from '../utils/queryHelpers.js';

const RESULT_LIMIT = 6;

function canSearch(req, permission) {
  return req.user.role === ROLES.SUPER_ADMIN || req.user.permissions?.includes(permission);
}

function withSearch(filter, searchFilter) {
  return searchFilter ? { $and: [filter, searchFilter] } : filter;
}

function result({ id, title, subtitle, status, type, href }) {
  return { id: id.toString(), title, subtitle, status, type, href };
}

export const globalSearch = asyncHandler(async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (query.length > 80) throw new ApiError(422, 'Search query must be 80 characters or fewer');
  if (query.length < 2) {
    return ApiResponse.success(res, { query, results: [] });
  }

  const permissions = [
    ['locations', PERMISSIONS.LOCATIONS_VIEW],
    ['chargers', PERMISSIONS.CHARGERS_VIEW],
    ['sessions', PERMISSIONS.SESSIONS_VIEW],
    ['drivers', PERMISSIONS.DRIVERS_VIEW],
    ['transactions', PERMISSIONS.TRANSACTIONS_VIEW],
    ['users', PERMISSIONS.SETTINGS_VIEW],
  ];
  const searchFilters = {
    locations: buildSearchFilter(query, ['name', 'siteId', 'city', 'address', 'postalCode']),
    chargers: buildSearchFilter(query, ['name', 'chargerId', 'serialNumber', 'manufacturer', 'model']),
    sessions: buildSearchFilter(query, ['sessionId', 'transactionId']),
    drivers: buildSearchFilter(query, ['name', 'driverCode', 'email']),
    transactions: buildSearchFilter(query, ['transactionRef', 'description']),
    users: buildSearchFilter(query, ['name', 'email']),
  };
  const tasks = permissions.map(async ([type, permission]) => {
    if (!canSearch(req, permission)) return [type, []];

    let items;
    if (type === 'locations') {
      const filter = { organizationId: req.tenantId };
      if (req.locationScopeIds) filter._id = { $in: req.locationScopeIds };
      items = await Location.find(withSearch(filter, searchFilters.locations))
        .select('name city status')
        .sort({ name: 1 })
        .limit(RESULT_LIMIT)
        .lean();
      return [type, items.map((item) => result({
        id: item._id,
        title: item.name,
        subtitle: item.city,
        status: item.status,
        type,
        href: `/locations?search=${encodeURIComponent(query)}`,
      }))];
    }

    if (type === 'chargers') {
      const filter = { organizationId: req.tenantId };
      if (req.locationScopeIds) filter.locationId = { $in: req.locationScopeIds };
      items = await Charger.find(withSearch(filter, searchFilters.chargers))
        .select('name chargerId maxPowerKw status locationId')
        .populate('locationId', 'name')
        .sort({ name: 1 })
        .limit(RESULT_LIMIT)
        .lean();
      return [type, items.map((item) => result({
        id: item._id,
        title: item.name,
        subtitle: `${item.chargerId} · ${item.maxPowerKw} kW${item.locationId?.name ? ` · ${item.locationId.name}` : ''}`,
        status: item.status,
        type,
        href: `/stations?search=${encodeURIComponent(query)}`,
      }))];
    }

    if (type === 'sessions') {
      const filter = { organizationId: req.tenantId };
      if (req.locationScopeIds) filter.locationId = { $in: req.locationScopeIds };
      if (req.fleetScopeId) filter.fleetId = req.fleetScopeId;
      if (req.driverScopeId) filter.driverId = req.driverScopeId;
      items = await ChargingSession.find(withSearch(filter, searchFilters.sessions))
        .select('sessionId transactionId status startTime locationId chargerId')
        .populate('locationId', 'name')
        .populate('chargerId', 'name chargerId')
        .sort({ startTime: -1 })
        .limit(RESULT_LIMIT)
        .lean();
      return [type, items.map((item) => result({
        id: item._id,
        title: item.sessionId,
        subtitle: `${item.chargerId?.name || item.chargerId?.chargerId || 'Charger'}${item.locationId?.name ? ` · ${item.locationId.name}` : ''}`,
        status: item.status,
        type,
        href: `/sessions?search=${encodeURIComponent(query)}`,
      }))];
    }

    if (type === 'drivers') {
      const filter = { organizationId: req.tenantId };
      if (req.fleetScopeId) filter.fleetId = req.fleetScopeId;
      if (req.driverScopeId) filter._id = req.driverScopeId;
      items = await Driver.find(withSearch(filter, searchFilters.drivers))
        .select('name driverCode email status')
        .sort({ name: 1 })
        .limit(RESULT_LIMIT)
        .lean();
      return [type, items.map((item) => result({
        id: item._id,
        title: item.name,
        subtitle: `${item.driverCode}${item.email ? ` · ${item.email}` : ''}`,
        status: item.status,
        type,
        href: `/drivers?search=${encodeURIComponent(query)}`,
      }))];
    }

    if (type === 'transactions') {
      const filter = { organizationId: req.tenantId };
      if (req.fleetScopeId) filter.fleetId = req.fleetScopeId;
      if (req.driverScopeId) filter.driverId = req.driverScopeId;
      items = await Transaction.find(withSearch(filter, searchFilters.transactions))
        .select('transactionRef description amount currency status')
        .sort({ processedAt: -1 })
        .limit(RESULT_LIMIT)
        .lean();
      return [type, items.map((item) => result({
        id: item._id,
        title: item.transactionRef,
        subtitle: item.description || `${item.amount} ${item.currency}`,
        status: item.status,
        type,
        href: `/transactions?search=${encodeURIComponent(query)}`,
      }))];
    }

    items = await User.find(withSearch(
      { organizationId: req.tenantId },
      searchFilters.users
    ))
      .select('name email role status')
      .sort({ name: 1 })
      .limit(RESULT_LIMIT)
      .lean();
    return [type, items.map((item) => result({
      id: item._id,
      title: item.name,
      subtitle: `${item.role} · ${item.email}`,
      status: item.status,
      type,
      href: '/settings',
    }))];
  });

  const results = Object.fromEntries(await Promise.all(tasks));
  return ApiResponse.success(res, { query, results });
});
