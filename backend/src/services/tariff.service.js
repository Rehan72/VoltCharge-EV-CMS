import { Tariff, TariffRule, TariffVersion } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { resolveTaxesForTariff } from './tax.service.js';
import { resolvePromotions } from './promotion.service.js';
import { resolveTariffAssignment, assertTariffCompatible, validateTariffContext } from './tariff-assignment.service.js';

const COMPONENT_DEFAULTS = {
  energy: true,
  time: true,
  sessionStart: true,
  fixedSession: true,
  parking: true,
  idle: true,
  minimum: false,
  maximum: false,
};

function tariffObject(tariff) {
  return typeof tariff.toObject === 'function' ? tariff.toObject() : tariff;
}

function localDateParts(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone || 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const weekdays = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    day: weekdays[values.weekday],
    time: `${values.hour}:${values.minute}`,
  };
}

function scheduledDayParts(parts, startTime, endTime) {
  const crossesMidnight = endTime <= startTime;
  const startsPreviousDay = crossesMidnight && parts.time < endTime;
  if (!startsPreviousDay) return parts;

  const previousDate = new Date(`${parts.date}T00:00:00.000Z`);
  previousDate.setUTCDate(previousDate.getUTCDate() - 1);
  return {
    ...parts,
    date: previousDate.toISOString().slice(0, 10),
    day: (parts.day + 6) % 7,
  };
}

function ruleMatches(rule, parts, atDate) {
  const effective = (!rule.effectiveFrom || new Date(rule.effectiveFrom) <= atDate) &&
    (!rule.effectiveTo || new Date(rule.effectiveTo) >= atDate);
  if (!effective) return false;
  const scheduledParts = scheduledDayParts(parts, rule.startTime, rule.endTime);
  if (rule.dayType === 'Holiday' && !rule.holidayDates?.includes(scheduledParts.date)) return false;
  if (rule.dayType === 'Weekday' && (scheduledParts.day === 0 || scheduledParts.day === 6)) return false;
  if (rule.dayType === 'Weekend' && scheduledParts.day !== 0 && scheduledParts.day !== 6) return false;
  if (rule.daysOfWeek?.length && !rule.daysOfWeek.includes(scheduledParts.day)) return false;
  if (rule.startTime < rule.endTime) {
    return parts.time >= rule.startTime && parts.time < rule.endTime;
  }
  return parts.time >= rule.startTime || parts.time < rule.endTime;
}

export function resolveTimeOfUseRule(rules, atDate, timezone = 'UTC') {
  const ordered = [...rules].sort((left, right) =>
    (right.priority || 0) - (left.priority || 0) ||
    String(left._id || '').localeCompare(String(right._id || ''))
  );
  return ordered.find((rule) =>
    ruleMatches(rule, localDateParts(atDate, rule.timezone || timezone), atDate)
  ) || null;
}

export async function resolveApplicableTariff({
  organizationId,
  locationId,
  chargerId,
  evseId,
  connectorId,
  fleetId = null,
  membershipTier = null,
  tariffId = null,
  atDate = new Date(),
}) {
  const context = {
    ...(await validateTariffContext({
      organizationId,
      connectorId,
      evseId,
      chargerId,
      locationId,
      atDate,
    })),
    fleetId,
    membershipTier,
  };

  if (tariffId) {
    const selected = await Tariff.findOne({ _id: tariffId, organizationId });
    if (!selected) throw new ApiError(404, 'Selected tariff not found for organization');
    if (!['Active', 'Scheduled'].includes(selected.status) || selected.effectiveFrom > atDate || (selected.effectiveTo && selected.effectiveTo < atDate)) {
      throw new ApiError(409, 'Selected tariff is not active for the requested date and time');
    }
    await assertTariffCompatible(selected, context);
    return selected;
  }

  const assigned = await resolveTariffAssignment(context);
  if (assigned) {
    await assertTariffCompatible(assigned.tariff, context);
    return assigned.tariff;
  }

  const dateFilter = {
    organizationId,
    status: { $in: ['Active', 'Scheduled'] },
    effectiveFrom: { $lte: atDate },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gte: atDate } }],
  };
  const legacyScopes = [
    ['Connector', 'connectorId', connectorId],
    ['EVSE', 'evseId', evseId],
    ['Charger', 'chargerId', chargerId],
    ['Location', 'locationId', locationId],
  ];

  for (const [scopeType, field, id] of legacyScopes) {
    if (!id) continue;
    const legacyTariff = await Tariff.findOne({ ...dateFilter, scopeType, [field]: id }).sort({ effectiveFrom: -1 });
    if (legacyTariff) {
      await assertTariffCompatible(legacyTariff, context);
      return legacyTariff;
    }
  }

  const defaultTariff = await Tariff.findOne({
    ...dateFilter,
    scopeType: 'Organization',
    isDefault: true,
  }).sort({ effectiveFrom: -1 });
  if (defaultTariff) {
    await assertTariffCompatible(defaultTariff, context);
    return defaultTariff;
  }

  const fallbackTariff = await Tariff.findOne(dateFilter).sort({ effectiveFrom: -1 });
  if (!fallbackTariff) throw new ApiError(400, 'No active tariff configured for this organization or site.');
  await assertTariffCompatible(fallbackTariff, context);
  return fallbackTariff;
}

export async function buildTariffSnapshot(tariff, {
  fleetDiscountPercent = 0,
  membershipDiscountPercent = 0,
  atDate = new Date(),
  promotionCodes = [],
  locationId = null,
  fleetId = null,
  membershipTier = null,
} = {}) {
  const plan = tariffObject(tariff);
  const rules = await TariffRule.find({
    organizationId: plan.organizationId,
    tariffId: plan._id,
    isActive: true,
    $or: [{ effectiveFrom: null }, { effectiveFrom: { $lte: atDate } }],
    $and: [{ $or: [{ effectiveTo: null }, { effectiveTo: { $gte: atDate } }] }],
  }).lean();
  const timezone = plan.timezone || 'UTC';
  const matchedRule = resolveTimeOfUseRule(rules, atDate, timezone);
  const multiplier = matchedRule?.multiplier || 1;
  const components = { ...COMPONENT_DEFAULTS, ...(plan.pricingComponents || {}) };
  const billingMethod = plan.billingMethod || 'EnergyAndTime';
  const energyEnabled = components.energy && ['Energy', 'EnergyAndTime'].includes(billingMethod);
  const timeEnabled = components.time && ['Time', 'EnergyAndTime'].includes(billingMethod);
  const energyPricePerKwh = matchedRule?.energyPricePerKwh ?? plan.energyPricePerKwh * multiplier;
  const timePricePerMinute = matchedRule?.timePricePerMinute ?? plan.timePricePerMinute * multiplier;
  const taxes = await resolveTaxesForTariff(plan, atDate);
  const promotions = await resolvePromotions({
    organizationId: plan.organizationId,
    codes: promotionCodes,
    atDate,
    locationId,
    tariffId: plan._id,
    fleetId,
    membershipTier,
  });
  const legacyDiscount = Math.min(
    100,
    Math.max(
      fleetDiscountPercent || plan.fleetDiscountPercent || 0,
      membershipDiscountPercent || plan.membershipDiscountPercent || 0
    )
  );

  return {
    tariffId: plan._id,
    version: plan.version || 1,
    tariffVersion: plan.version || 1,
    name: plan.name,
    code: plan.code,
    currency: plan.currency,
    billingMethod,
    timezone,
    energyPricePerKwh: energyEnabled ? energyPricePerKwh : 0,
    timePricePerMinute: timeEnabled ? timePricePerMinute : 0,
    sessionStartFee: components.sessionStart ? plan.sessionStartFee || 0 : 0,
    fixedChargingFee: components.fixedSession ? plan.fixedChargingFee || 0 : 0,
    parkingFeePerMinute: components.parking ? plan.parkingFeePerMinute || 0 : 0,
    idleFeePerMinute: components.idle ? plan.idleFeePerMinute || 0 : 0,
    idleGracePeriodMinutes: plan.idleGracePeriodMinutes ?? 15,
    minimumChargingFee: components.minimum ? plan.minimumChargingFee || 0 : 0,
    maximumSessionFee: components.maximum ? plan.maximumSessionFee ?? null : null,
    pricingComponents: components,
    taxInclusive: plan.taxInclusive || false,
    taxRatePercent: plan.taxRatePercent || 0,
    serviceChargePercent: plan.serviceChargePercent || 0,
    taxes,
    appliedDiscountPercent: legacyDiscount,
    promotions: promotions.map((promotion) => ({
      promotionId: promotion._id,
      name: promotion.name,
      code: promotion.code,
      discountType: promotion.discountType,
      value: promotion.value,
      currency: promotion.currency,
      maxDiscountAmount: promotion.maxDiscountAmount,
      minimumTransactionAmount: promotion.minimumTransactionAmount,
    })),
    appliedRuleId: matchedRule?._id || null,
    appliedRuleName: matchedRule ? `${matchedRule.name} (${matchedRule.rateType})` : 'Base Rate',
    capturedAt: atDate,
  };
}

export async function recordTariffVersion(tariff, { action, userId = null } = {}) {
  const plan = tariffObject(tariff);
  const rules = await TariffRule.find({ organizationId: plan.organizationId, tariffId: plan._id }).lean();
  return TariffVersion.create({
    organizationId: plan.organizationId,
    tariffId: plan._id,
    version: plan.version || 1,
    action,
    snapshot: { tariff: plan, rules },
    changedBy: userId,
  });
}

export async function getEffectiveTariffForConnector(context) {
  const assignment = await resolveTariffAssignment(context);
  const tariff = assignment?.tariff || await resolveApplicableTariff(context);
  return {
    tariff,
    assignment: assignment?.assignment || null,
  };
}

