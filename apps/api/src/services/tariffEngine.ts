import { Tariff, TariffRule } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

function isTimeInWindow(timeHHMM: string, startHHMM: string, endHHMM: string) {
  if (startHHMM <= endHHMM) return timeHHMM >= startHHMM && timeHHMM <= endHHMM;
  return timeHHMM >= startHHMM || timeHHMM <= endHHMM;
}

export async function resolveApplicableTariff({
  organizationId,
  locationId,
  chargerId,
  connectorId,
  tariffId = null,
  atDate = new Date(),
}: any) {
  if (tariffId) {
    const explicit = await Tariff.findOne({ _id: tariffId, organizationId });
    if (!explicit) throw new ApiError(404, 'Selected tariff not found');
    return explicit;
  }

  const dateFilter = {
    organizationId,
    status: 'Active',
    effectiveFrom: { $lte: atDate },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gte: atDate } }],
  };

  if (connectorId) {
    const t = await Tariff.findOne({ ...dateFilter, scopeType: 'Connector', connectorId }).sort({ effectiveFrom: -1 });
    if (t) return t;
  }
  if (chargerId) {
    const t = await Tariff.findOne({ ...dateFilter, scopeType: 'Charger', chargerId }).sort({ effectiveFrom: -1 });
    if (t) return t;
  }
  if (locationId) {
    const t = await Tariff.findOne({ ...dateFilter, scopeType: 'Location', locationId }).sort({ effectiveFrom: -1 });
    if (t) return t;
  }
  const def = await Tariff.findOne({ ...dateFilter, scopeType: 'Organization', isDefault: true }).sort({ effectiveFrom: -1 });
  if (def) return def;

  const fallback = await Tariff.findOne(dateFilter).sort({ effectiveFrom: -1 });
  if (!fallback) throw new ApiError(400, 'No active tariff configured for organization.');
  return fallback;
}

export async function buildTariffSnapshot(
  tariff: any,
  { fleetDiscountPercent = 0, membershipDiscountPercent = 0, atDate = new Date() } = {}
) {
  const rules = await TariffRule.find({
    organizationId: tariff.organizationId,
    tariffId: tariff._id,
    isActive: true,
  }).sort({ priority: 1 });

  const day = atDate.getUTCDay();
  const isWeekend = day === 0 || day === 6;
  const hhmm = atDate.toISOString().slice(11, 16);

  const matchedRule = rules.find((rule) => {
    const dayOk =
      rule.dayType === 'All' ||
      (rule.dayType === 'Weekend' && isWeekend) ||
      (rule.dayType === 'Weekday' && !isWeekend);
    return dayOk && isTimeInWindow(hhmm, rule.startTime, rule.endTime);
  });

  const multiplier = matchedRule?.multiplier || 1;
  const energyPrice =
    matchedRule?.energyPricePerKwh !== undefined && matchedRule?.energyPricePerKwh !== null
      ? matchedRule.energyPricePerKwh
      : tariff.energyPricePerKwh * multiplier;
  const timePrice =
    matchedRule?.timePricePerMinute !== undefined && matchedRule?.timePricePerMinute !== null
      ? matchedRule.timePricePerMinute
      : tariff.timePricePerMinute * multiplier;

  const appliedDiscountPercent = Math.min(
    50,
    Math.max(
      fleetDiscountPercent || tariff.fleetDiscountPercent || 0,
      membershipDiscountPercent || tariff.membershipDiscountPercent || 0
    )
  );

  return {
    tariffId: tariff._id,
    name: tariff.name,
    code: tariff.code,
    version: tariff.version || 1,
    currency: tariff.currency,
    energyPricePerKwh: round2(energyPrice),
    timePricePerMinute: round2(timePrice),
    sessionStartFee: round2(tariff.sessionStartFee),
    fixedChargingFee: round2(tariff.fixedChargingFee),
    parkingFeePerMinute: round2(tariff.parkingFeePerMinute),
    idleFeePerMinute: round2(tariff.idleFeePerMinute),
    idleGracePeriodMinutes: tariff.idleGracePeriodMinutes ?? 15,
    taxRatePercent: tariff.taxRatePercent ?? 18,
    serviceChargePercent: tariff.serviceChargePercent ?? 0,
    appliedDiscountPercent,
    appliedRuleName: matchedRule ? `${matchedRule.name} (${matchedRule.rateType})` : 'Base Rate',
    capturedAt: atDate,
  };
}

export function calculateSessionCost(
  snapshot: any,
  { energyConsumedKwh = 0, durationMinutes = 0, parkingMinutes = 0, idleMinutes = 0 }
) {
  const energyCost = round2(energyConsumedKwh * (snapshot.energyPricePerKwh || 0));
  const timeCost = round2(durationMinutes * (snapshot.timePricePerMinute || 0));
  const sessionStartFee = round2(snapshot.sessionStartFee || 0);
  const fixedChargingFee = round2(snapshot.fixedChargingFee || 0);
  const parkingFee = round2(parkingMinutes * (snapshot.parkingFeePerMinute || 0));
  const billableIdle = Math.max(0, idleMinutes - (snapshot.idleGracePeriodMinutes || 0));
  const idleFee = round2(billableIdle * (snapshot.idleFeePerMinute || 0));

  const subtotal = round2(energyCost + timeCost + sessionStartFee + fixedChargingFee + parkingFee + idleFee);
  const discountAmount = round2(subtotal * ((snapshot.appliedDiscountPercent || 0) / 100));
  const discountedSubtotal = Math.max(0, round2(subtotal - discountAmount));
  const serviceCharge = round2(discountedSubtotal * ((snapshot.serviceChargePercent || 0) / 100));
  const taxableAmount = round2(discountedSubtotal + serviceCharge);
  const taxAmount = round2(taxableAmount * ((snapshot.taxRatePercent || 0) / 100));
  const totalAmount = round2(taxableAmount + taxAmount);

  return {
    energyCost,
    timeCost,
    sessionStartFee,
    fixedChargingFee,
    parkingFee,
    idleFee,
    subtotal,
    discountAmount,
    serviceCharge,
    taxAmount,
    totalAmount,
    currency: snapshot.currency || 'INR',
  };
}
