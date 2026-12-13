import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getAnalyticsReport, getDashboardOverview } from '../services/analyticsService.js';
import { PERMISSIONS } from '../constants/roles.js';
import { ApiError } from '../utils/ApiError.js';

function addCalendarDay(date) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

function getTimezoneOffsetMs(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return (
    Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
      Number(values.second)
    ) - date.getTime()
  );
}

function localMidnightToUtc(date, timeZone) {
  const [year, month, day] = date.split('-').map(Number);
  const utcGuess = Date.UTC(year, month - 1, day);
  let timestamp = utcGuess;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    timestamp = utcGuess - getTimezoneOffsetMs(new Date(timestamp), timeZone);
  }
  return new Date(timestamp);
}

function parseDashboardFilters(req) {
  const { locationId, chargerType, from, to, timezone } = req.query;
  const errors = [];
  if (locationId !== undefined && (typeof locationId !== 'string' || !/^[a-f\d]{24}$/i.test(locationId))) {
    errors.push('locationId must be a valid ID');
  }
  if (chargerType !== undefined && (typeof chargerType !== 'string' || !['AC', 'DC'].includes(chargerType))) {
    errors.push('chargerType must be AC or DC');
  }
  for (const [field, value] of [['from', from], ['to', to]]) {
    const parsedDate = typeof value === 'string' ? new Date(`${value}T00:00:00.000Z`) : null;
    if (
      value !== undefined &&
      (typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !parsedDate ||
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== value)
    ) {
      errors.push(`${field} must be a valid YYYY-MM-DD date`);
    }
  }
  if (typeof from === 'string' && typeof to === 'string' && from > to) {
    errors.push('from must not be after to');
  }
  if (timezone !== undefined && (typeof timezone !== 'string' || !timezone)) {
    errors.push('timezone must be a valid IANA timezone');
  }

  const resolvedTimezone =
    typeof timezone === 'string' && timezone
      ? timezone
      : req.user.timezone || req.organization.defaultTimezone || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: resolvedTimezone }).format();
  } catch {
    errors.push('timezone must be a valid IANA timezone');
  }
  if (errors.length) throw new ApiError(422, 'Invalid dashboard filters', errors);

  const dateRange = {};
  if (from) dateRange.$gte = localMidnightToUtc(from, resolvedTimezone);
  if (to) dateRange.$lt = localMidnightToUtc(addCalendarDay(to), resolvedTimezone);
  return {
    locationId,
    chargerType,
    dateRange: Object.keys(dateRange).length ? dateRange : undefined,
    timezone: resolvedTimezone,
  };
}

export const getOverview = asyncHandler(async (req, res) => {
  const filters = parseDashboardFilters(req);
  const data = await getDashboardOverview(req.tenantId, {
    locationIds: req.locationScopeIds,
    fleetId: req.fleetScopeId,
    driverId: req.driverScopeId,
    includeTransactions: req.user.permissions.includes(PERMISSIONS.TRANSACTIONS_VIEW),
    ...filters,
    heartbeatIntervalSec: req.organization.ocppConfig?.heartbeatIntervalSec,
  });
  return ApiResponse.success(res, data);
});

export const getAnalytics = asyncHandler(async (req, res) => {
  const filters = parseDashboardFilters(req);
  const period = req.query.period || 'daily';
  if (!['daily', 'weekly', 'monthly', 'yearly'].includes(period)) {
    throw new ApiError(422, 'period must be daily, weekly, monthly, or yearly');
  }
  const days = Math.min(365, Math.max(1, parseInt(req.query.days, 10) || 30));
  const data = await getAnalyticsReport(req.tenantId, {
    period,
    days,
    locationIds: req.locationScopeIds,
    fleetId: req.fleetScopeId,
    driverId: req.driverScopeId,
    ...filters,
  });
  return ApiResponse.success(res, data);
});
