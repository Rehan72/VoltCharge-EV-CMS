import mongoose from 'mongoose';
import {
  Charger,
  ChargingSession,
  Connector,
  EVSE,
  Location,
  Tariff,
  TariffAssignment,
  TariffRule,
  TariffVersion,
  TaxConfiguration,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildSearchFilter, parsePagination, parseSort } from '../utils/queryHelpers.js';
import { calculatePricing } from '../services/tariff-calculation.service.js';
import { recordTariffVersion } from '../services/tariff.service.js';
import { recordAudit } from '../services/auditService.js';

function effectiveTariffStatus(tariff, atDate = new Date()) {
  if (['Active', 'Scheduled'].includes(tariff.status) && tariff.effectiveTo && tariff.effectiveTo < atDate) return 'Expired';
  if (tariff.status === 'Scheduled' && tariff.effectiveFrom <= atDate) return 'Active';
  if (tariff.status === 'Active' && tariff.effectiveFrom > atDate) return 'Scheduled';
  return tariff.status;
}

function assertPricingBounds(tariff) {
  const components = tariff.pricingComponents || {};
  if (components.minimum && components.maximum &&
      tariff.minimumChargingFee > tariff.maximumSessionFee) {
    throw new ApiError(422, 'Maximum session fee must be greater than or equal to the minimum charging fee');
  }
}

async function assertTariffReferences(payload, organizationId) {
  const refs = [
    [Location, 'locationId'],
    [Charger, 'chargerId'],
    [EVSE, 'evseId'],
    [Connector, 'connectorId'],
  ];
  const resolved = {};
  for (const [Model, field] of refs) {
    const id = payload[field];
    if (!id) continue;
    if (!mongoose.isValidObjectId(id)) throw new ApiError(422, `Invalid ${field}`);
    resolved[field] = await Model.findOne({ _id: id, organizationId }).lean();
    if (!resolved[field]) throw new ApiError(404, `${field} was not found for this organization`);
  }
  if (resolved.chargerId && resolved.locationId &&
      String(resolved.chargerId.locationId) !== String(resolved.locationId._id)) {
    throw new ApiError(422, 'Charger does not belong to the selected location');
  }
  if (resolved.evseId && resolved.chargerId &&
      String(resolved.evseId.chargerId) !== String(resolved.chargerId._id)) {
    throw new ApiError(422, 'EVSE does not belong to the selected charger');
  }
  if (resolved.connectorId && resolved.chargerId &&
      String(resolved.connectorId.chargerId) !== String(resolved.chargerId._id)) {
    throw new ApiError(422, 'Connector does not belong to the selected charger');
  }
  if (payload.taxConfigurationIds?.length) {
    const ids = [...new Set(payload.taxConfigurationIds)];
    if (ids.some((id) => !mongoose.isValidObjectId(id)) ||
        await TaxConfiguration.countDocuments({ organizationId, _id: { $in: ids } }) !== ids.length) {
      throw new ApiError(422, 'Tariff contains a tax configuration outside this organization');
    }
  }
  if (payload.scopeType === 'Location' && !payload.locationId) throw new ApiError(422, 'A location is required for a location-scoped tariff');
  if (payload.scopeType === 'Charger' && !payload.chargerId) throw new ApiError(422, 'A charger is required for a charger-scoped tariff');
  if (payload.scopeType === 'EVSE' && !payload.evseId) throw new ApiError(422, 'An EVSE is required for an EVSE-scoped tariff');
  if (payload.scopeType === 'Connector' && !payload.connectorId) throw new ApiError(422, 'A connector is required for a connector-scoped tariff');
}

export const listTariffs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, { createdAt: -1 }, ['name', 'energyPricePerKwh', 'status', 'effectiveFrom']);
  const filter = { organizationId: req.tenantId };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.currency) filter.currency = req.query.currency;
  const searchFilter = buildSearchFilter(req.query.search, ['name', 'code', 'description']);
  if (searchFilter) Object.assign(filter, searchFilter);

  const [tariffs, total] = await Promise.all([
    Tariff.find(filter)
      .populate('locationId', 'name siteId')
      .populate('chargerId', 'name chargerId')
      .populate('evseId', 'evseId')
      .populate('connectorId', 'portId')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Tariff.countDocuments(filter),
  ]);
  const ids = tariffs.map((tariff) => tariff._id);
  const rules = await TariffRule.find({ organizationId: req.tenantId, tariffId: { $in: ids } }).sort({ priority: -1 }).lean();
  const items = tariffs.map((tariff) => ({
    ...tariff,
    status: effectiveTariffStatus(tariff),
    rules: rules.filter((rule) => rule.tariffId.toString() === tariff._id.toString()),
  }));
  return ApiResponse.paginated(res, items, total, page, limit);
});

export const getTariff = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid tariff ID');
  const tariff = await Tariff.findOne({ _id: req.params.id, organizationId: req.tenantId })
    .populate('locationId', 'name siteId')
    .populate('chargerId', 'name chargerId')
    .populate('evseId', 'evseId')
    .populate('connectorId', 'portId')
    .lean();
  if (!tariff) throw new ApiError(404, 'Tariff not found');
  const [rules, assignments] = await Promise.all([
    TariffRule.find({ organizationId: req.tenantId, tariffId: tariff._id }).sort({ priority: -1 }).lean(),
    TariffAssignment.find({ organizationId: req.tenantId, tariffId: tariff._id }).lean(),
  ]);
  return ApiResponse.success(res, { ...tariff, status: effectiveTariffStatus(tariff), rules, assignments });
});

export const getTariffDashboard = asyncHandler(async (req, res) => {
  const now = new Date();
  const [tariffs, assignments, recentChanges] = await Promise.all([
    Tariff.find({ organizationId: req.tenantId }).select('status effectiveFrom effectiveTo energyPricePerKwh currency').lean(),
    TariffAssignment.find({ organizationId: req.tenantId, status: 'Active' }).select('scopeType targetId').lean(),
    TariffVersion.find({ organizationId: req.tenantId })
      .populate('changedBy', 'name')
      .sort({ changedAt: -1 })
      .limit(10)
      .lean(),
  ]);

  const statusCounts = { total: tariffs.length, active: 0, draft: 0, scheduled: 0, expired: 0, archived: 0 };
  for (const tariff of tariffs) {
    const status = effectiveTariffStatus(tariff, now);
    if (status === 'Active') statusCounts.active += 1;
    else if (status === 'Draft') statusCounts.draft += 1;
    else if (status === 'Scheduled') statusCounts.scheduled += 1;
    else if (status === 'Expired') statusCounts.expired += 1;
    else statusCounts.archived += 1;
  }
  const prices = tariffs
    .filter((tariff) => effectiveTariffStatus(tariff, now) === 'Active')
    .map((tariff) => tariff.energyPricePerKwh);
  return ApiResponse.success(res, {
    ...statusCounts,
    locationsAssigned: new Set(assignments
      .filter((item) => item.scopeType === 'Location')
      .map((item) => item.targetId?.toString())
      .filter(Boolean)).size,
    chargersAssigned: new Set(assignments
      .filter((item) => item.scopeType === 'Charger')
      .map((item) => item.targetId?.toString())
      .filter(Boolean)).size,
    averagePricePerKwh: prices.length ? Math.round((prices.reduce((sum, price) => sum + price, 0) / prices.length) * 100) / 100 : 0,
    recentChanges,
  });
});

export const createTariff = asyncHandler(async (req, res) => {
  const { isDefault = false, ...payload } = req.body;
  await assertTariffReferences(payload, req.tenantId);
  assertPricingBounds(payload);
  if (payload.effectiveTo && new Date(payload.effectiveTo) < new Date(payload.effectiveFrom || Date.now())) {
    throw new ApiError(422, 'Tariff end date must be on or after its effective start date');
  }
  const tariff = await Tariff.create({
    ...payload,
    organizationId: req.tenantId,
    createdBy: req.user._id,
    status: 'Draft',
    isDefault,
  });
  if (isDefault) {
    await Tariff.updateMany({ organizationId: req.tenantId, _id: { $ne: tariff._id }, isDefault: true }, { isDefault: false });
  }
  await recordTariffVersion(tariff, { action: 'Created', userId: req.user._id });
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TARIFF_CREATED',
    resourceType: 'Tariff',
    resourceId: tariff._id,
    details: { code: tariff.code },
  });
  return ApiResponse.success(res, tariff, 'Tariff created as a draft', 201);
});

export const updateTariff = asyncHandler(async (req, res) => {
  const tariff = await Tariff.findOne({ _id: req.params.id, organizationId: req.tenantId });
  if (!tariff) throw new ApiError(404, 'Tariff not found');
  const { isDefault, status, ...changes } = req.body;
  if (status !== undefined) throw new ApiError(422, 'Use activate/deactivate actions to change tariff status');
  const mergedChanges = { ...changes };
  if (changes.pricingComponents) {
    mergedChanges.pricingComponents = {
      ...(tariff.pricingComponents?.toObject?.() || tariff.pricingComponents || {}),
      ...changes.pricingComponents,
    };
  }
  const candidate = { ...tariff.toObject(), ...mergedChanges };
  await assertTariffReferences(candidate, req.tenantId);
  assertPricingBounds(candidate);
  if (candidate.effectiveTo && new Date(candidate.effectiveTo) < new Date(candidate.effectiveFrom)) {
    throw new ApiError(422, 'Tariff end date must be on or after its effective start date');
  }
  if (isDefault) {
    await Tariff.updateMany({ organizationId: req.tenantId, _id: { $ne: tariff._id }, isDefault: true }, { isDefault: false });
    tariff.isDefault = true;
  } else if (isDefault === false) {
    tariff.isDefault = false;
  }
  Object.assign(tariff, mergedChanges);
  tariff.updatedBy = req.user._id;
  tariff.version += 1;
  await tariff.save();
  await recordTariffVersion(tariff, { action: 'Updated', userId: req.user._id });
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TARIFF_UPDATED',
    resourceType: 'Tariff',
    resourceId: tariff._id,
    details: { version: tariff.version },
  });
  return ApiResponse.success(res, tariff, 'Tariff updated');
});

export const duplicateTariff = asyncHandler(async (req, res) => {
  const original = await Tariff.findOne({ _id: req.params.id, organizationId: req.tenantId }).lean();
  if (!original) throw new ApiError(404, 'Tariff not found');
  const { _id, __v, createdAt, updatedAt, ...copy } = original;
  const tariff = await Tariff.create({
    ...copy,
    name: `Copy of ${original.name}`.slice(0, 120),
    code: `${original.code.slice(0, 30)}-COPY-${Date.now().toString(36).toUpperCase()}`,
    status: 'Draft',
    isDefault: false,
    version: 1,
    createdBy: req.user._id,
    updatedBy: null,
  });
  await recordTariffVersion(tariff, { action: 'Created', userId: req.user._id });
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TARIFF_DUPLICATED',
    resourceType: 'Tariff',
    resourceId: tariff._id,
    details: { sourceTariffId: original._id },
  });
  return ApiResponse.success(res, tariff, 'Tariff duplicated as a draft', 201);
});

export const activateTariff = asyncHandler(async (req, res) => {
  const tariff = await Tariff.findOne({ _id: req.params.id, organizationId: req.tenantId });
  if (!tariff) throw new ApiError(404, 'Tariff not found');
  if (tariff.status === 'Archived') throw new ApiError(409, 'Archived tariffs cannot be activated; duplicate the tariff to create a new plan');
  const now = new Date();
  if (tariff.effectiveTo && tariff.effectiveTo < now) throw new ApiError(409, 'An expired tariff cannot be activated');
  tariff.status = tariff.effectiveFrom > now ? 'Scheduled' : 'Active';
  tariff.updatedBy = req.user._id;
  tariff.version += 1;
  await tariff.save();
  if (tariff.isDefault && tariff.status === 'Active') {
    await Tariff.updateMany({ organizationId: req.tenantId, _id: { $ne: tariff._id }, isDefault: true }, { isDefault: false });
  }
  await recordTariffVersion(tariff, { action: 'Activated', userId: req.user._id });
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TARIFF_ACTIVATED',
    resourceType: 'Tariff',
    resourceId: tariff._id,
    details: { status: tariff.status, version: tariff.version },
  });
  return ApiResponse.success(res, tariff, tariff.status === 'Scheduled' ? 'Tariff scheduled' : 'Tariff activated');
});

export const deactivateTariff = asyncHandler(async (req, res) => {
  const tariff = await Tariff.findOne({ _id: req.params.id, organizationId: req.tenantId });
  if (!tariff) throw new ApiError(404, 'Tariff not found');
  tariff.status = 'Archived';
  tariff.isDefault = false;
  tariff.updatedBy = req.user._id;
  tariff.version += 1;
  await tariff.save();
  await recordTariffVersion(tariff, { action: 'Archived', userId: req.user._id });
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TARIFF_ARCHIVED',
    resourceType: 'Tariff',
    resourceId: tariff._id,
  });
  return ApiResponse.success(res, tariff, 'Tariff archived');
});

export const deleteTariff = asyncHandler(async (req, res) => {
  const tariff = await Tariff.findOne({ _id: req.params.id, organizationId: req.tenantId });
  if (!tariff) throw new ApiError(404, 'Tariff not found');
  const sessionsUsingTariff = await ChargingSession.exists({ organizationId: req.tenantId, tariffId: tariff._id });
  if (sessionsUsingTariff) throw new ApiError(409, 'Tariffs used by charging sessions cannot be deleted; archive them instead');
  await Promise.all([
    TariffRule.deleteMany({ organizationId: req.tenantId, tariffId: tariff._id }),
    TariffAssignment.deleteMany({ organizationId: req.tenantId, tariffId: tariff._id }),
    Tariff.deleteOne({ _id: tariff._id, organizationId: req.tenantId }),
  ]);
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TARIFF_DELETED',
    resourceType: 'Tariff',
    resourceId: tariff._id,
    details: { code: tariff.code },
  });
  return ApiResponse.success(res, null, 'Tariff deleted');
});

function clockMinutes(value) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

const MINUTES_PER_DAY = 1440;
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

function timeSegments(rule, dayOffset = 0) {
  const start = clockMinutes(rule.startTime);
  const end = clockMinutes(rule.endTime);
  const startMinute = dayOffset * MINUTES_PER_DAY + start;
  const endMinute = dayOffset * MINUTES_PER_DAY + end + (end <= start ? MINUTES_PER_DAY : 0);
  return [[startMinute, endMinute]];
}

function daySet(rule) {
  const allowedByType = rule.dayType === 'Weekday'
    ? new Set([1, 2, 3, 4, 5])
    : rule.dayType === 'Weekend'
      ? new Set([0, 6])
      : new Set([0, 1, 2, 3, 4, 5, 6]);
  if (!rule.daysOfWeek?.length) return allowedByType;
  return new Set(rule.daysOfWeek.filter((day) => allowedByType.has(day)));
}

function overlaps(leftSegments, rightSegments) {
  return leftSegments.some(([leftStart, leftEnd]) =>
    rightSegments.some(([rightStart, rightEnd]) =>
      leftStart < rightEnd && rightStart < leftEnd
    )
  );
}

function weeklySegments(rule) {
  const segments = [];
  for (const day of daySet(rule)) {
    const [segment] = timeSegments(rule, day);
    segments.push(segment, [segment[0] - MINUTES_PER_WEEK, segment[1] - MINUTES_PER_WEEK]);
  }
  return segments;
}

function holidaySegments(rule) {
  return (rule.holidayDates || []).flatMap((date) => {
    const day = Math.floor(Date.parse(`${date}T00:00:00.000Z`) / 86400000);
    return timeSegments(rule, day);
  });
}

function holidayAndWeeklyOverlap(holidayRule, weeklyRule) {
  const weeklyDays = daySet(weeklyRule);
  const weeklyIntervals = [];
  for (const date of holidayRule.holidayDates || []) {
    const absoluteDay = Math.floor(Date.parse(`${date}T00:00:00.000Z`) / 86400000);
    const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
    for (const offset of [-1, 0]) {
      const startDay = absoluteDay + offset;
      const startWeekday = (weekday + offset + 7) % 7;
      if (!weeklyDays.has(startWeekday)) continue;
      weeklyIntervals.push(...timeSegments(weeklyRule, startDay));
    }
  }
  return overlaps(holidaySegments(holidayRule), weeklyIntervals);
}

function ruleWindowsOverlap(left, right) {
  const effectiveOverlap =
    (!left.effectiveTo || !right.effectiveFrom || new Date(left.effectiveTo) >= new Date(right.effectiveFrom)) &&
    (!right.effectiveTo || !left.effectiveFrom || new Date(right.effectiveTo) >= new Date(left.effectiveFrom));
  if (!effectiveOverlap) return false;
  if ((left.timezone || 'UTC') !== (right.timezone || 'UTC')) return true;

  const leftHoliday = left.dayType === 'Holiday';
  const rightHoliday = right.dayType === 'Holiday';
  if (leftHoliday && rightHoliday) {
    return overlaps(holidaySegments(left), holidaySegments(right));
  }
  if (leftHoliday) return holidayAndWeeklyOverlap(left, right);
  if (rightHoliday) return holidayAndWeeklyOverlap(right, left);

  const leftSegments = weeklySegments(left);
  const rightSegments = weeklySegments(right);
  return overlaps(leftSegments, rightSegments);
}

async function assertNoAmbiguousTariffRule(candidate, organizationId, excludeId = null) {
  if (candidate.isActive === false) return;
  const siblings = await TariffRule.find({
    organizationId,
    tariffId: candidate.tariffId,
    isActive: true,
    priority: candidate.priority,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  }).lean();
  if (siblings.some((rule) => ruleWindowsOverlap(candidate, rule))) {
    throw new ApiError(409, 'This time window overlaps a rule with the same priority; choose a different priority to define precedence');
  }
}

export const createTariffRule = asyncHandler(async (req, res) => {
  const tariff = await Tariff.findOne({ _id: req.body.tariffId, organizationId: req.tenantId });
  if (!tariff) throw new ApiError(404, 'Tariff not found');
  if (req.body.effectiveFrom && req.body.effectiveTo && new Date(req.body.effectiveFrom) > new Date(req.body.effectiveTo)) {
    throw new ApiError(422, 'Rule end date must be on or after its effective start date');
  }
  await assertNoAmbiguousTariffRule(req.body, req.tenantId);
  const rule = await TariffRule.create({ ...req.body, organizationId: req.tenantId });
  tariff.version += 1;
  tariff.updatedBy = req.user._id;
  await tariff.save();
  await recordTariffVersion(tariff, { action: 'Updated', userId: req.user._id });
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TARIFF_RULE_CREATED',
    resourceType: 'TariffRule',
    resourceId: rule._id,
    details: { tariffId: tariff._id, priority: rule.priority },
  });
  return ApiResponse.success(res, rule, 'Tariff time-of-use rule created', 201);
});

export const updateTariffRule = asyncHandler(async (req, res) => {
  const rule = await TariffRule.findOne({ _id: req.params.ruleId, organizationId: req.tenantId });
  if (!rule) throw new ApiError(404, 'Tariff rule not found');
  const candidate = { ...rule.toObject(), ...req.body, tariffId: rule.tariffId };
  await assertNoAmbiguousTariffRule(candidate, req.tenantId, rule._id);
  Object.assign(rule, req.body);
  await rule.save();
  const tariff = await Tariff.findOne({ _id: rule.tariffId, organizationId: req.tenantId });
  if (tariff) {
    tariff.version += 1;
    tariff.updatedBy = req.user._id;
    await tariff.save();
    await recordTariffVersion(tariff, { action: 'Updated', userId: req.user._id });
  }
  return ApiResponse.success(res, rule, 'Tariff time-of-use rule updated');
});

export const deleteTariffRule = asyncHandler(async (req, res) => {
  const existing = await TariffRule.findOne({ _id: req.params.ruleId, organizationId: req.tenantId });
  if (!existing) throw new ApiError(404, 'Tariff rule not found');
  const deleted = await TariffRule.findOneAndDelete({ _id: req.params.ruleId, organizationId: req.tenantId });
  const tariff = await Tariff.findOne({ _id: existing.tariffId, organizationId: req.tenantId });
  if (tariff) {
    tariff.version += 1;
    tariff.updatedBy = req.user._id;
    await tariff.save();
    await recordTariffVersion(tariff, { action: 'Updated', userId: req.user._id });
  }
  return ApiResponse.success(res, null, 'Tariff rule deleted');
});

export const getTariffHistory = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { organizationId: req.tenantId, tariffId: req.params.id };
  if (!await Tariff.exists({ _id: req.params.id, organizationId: req.tenantId })) throw new ApiError(404, 'Tariff not found');
  const [versions, total] = await Promise.all([
    TariffVersion.find(filter).populate('changedBy', 'name email').sort({ version: -1 }).skip(skip).limit(limit).lean(),
    TariffVersion.countDocuments(filter),
  ]);
  return ApiResponse.paginated(res, versions, total, page, limit);
});

export const previewTariffCost = asyncHandler(async (req, res) => {
  const result = await calculatePricing({
    organizationId: req.tenantId,
    ...req.body,
    chargingAt: req.body.chargingAt ? new Date(req.body.chargingAt) : new Date(),
  });
  return ApiResponse.success(res, result);
});
