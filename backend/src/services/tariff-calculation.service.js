import { ApiError } from '../utils/ApiError.js';
import { calculateTaxes } from './tax.service.js';
import { toMoneyNumber, toScaled, multiplyScaled, percentOf, sumScaled, toMinorUnits } from './money.js';
import { resolveApplicableTariff, buildTariffSnapshot } from './tariff.service.js';
import { resolveTariffAssignment, validateTariffContext } from './tariff-assignment.service.js';

function unitCost(quantity, rate) {
  return multiplyScaled(toScaled(quantity), toScaled(rate));
}

function applyPromotionDiscount(amount, promotion, currency) {
  const minimum = toScaled(promotion.minimumTransactionAmount || 0);
  if (amount < minimum) return 0n;

  let discount;
  if (promotion.discountType === 'Percentage') {
    discount = percentOf(amount, toScaled(promotion.value));
    if (promotion.maxDiscountAmount !== null && promotion.maxDiscountAmount !== undefined) {
      discount = discount < toScaled(promotion.maxDiscountAmount)
        ? discount
        : toScaled(promotion.maxDiscountAmount);
    }
  } else {
    if (promotion.currency !== currency) {
      throw new ApiError(400, `Promotion '${promotion.code}' currency does not match the tariff currency.`);
    }
    discount = toScaled(promotion.value);
  }
  return discount > amount ? amount : discount;
}

export function calculateSessionCost(snapshot, {
  energyConsumedKwh = 0,
  durationMinutes = 0,
  parkingMinutes = 0,
  idleMinutes = 0,
}) {
  const energyCostRaw = unitCost(energyConsumedKwh, snapshot.energyPricePerKwh || 0);
  const timeCostRaw = unitCost(durationMinutes, snapshot.timePricePerMinute || 0);
  const startFeeRaw = toScaled(snapshot.sessionStartFee || 0);
  const fixedFeeRaw = toScaled(snapshot.fixedChargingFee || 0);
  const parkingFeeRaw = unitCost(parkingMinutes, snapshot.parkingFeePerMinute || 0);
  const billableIdleMinutes = Math.max(0, idleMinutes - (snapshot.idleGracePeriodMinutes || 0));
  const idleFeeRaw = unitCost(billableIdleMinutes, snapshot.idleFeePerMinute || 0);

  const components = {
    Energy: energyCostRaw,
    Time: timeCostRaw,
    SessionFee: startFeeRaw + fixedFeeRaw,
    Parking: parkingFeeRaw,
    Idle: idleFeeRaw,
  };
  let subtotalRaw = sumScaled(Object.values(components));
  let minimumFeeAdjustment = 0n;
  if (snapshot.minimumChargingFee && subtotalRaw > 0n && subtotalRaw < toScaled(snapshot.minimumChargingFee)) {
    minimumFeeAdjustment = toScaled(snapshot.minimumChargingFee) - subtotalRaw;
    subtotalRaw += minimumFeeAdjustment;
  }

  const maximumFeeAdjustment = snapshot.maximumSessionFee !== null &&
    snapshot.maximumSessionFee !== undefined &&
    subtotalRaw > toScaled(snapshot.maximumSessionFee)
    ? toScaled(snapshot.maximumSessionFee) - subtotalRaw
    : 0n;
  subtotalRaw += maximumFeeAdjustment;
  components.Subtotal = subtotalRaw;

  let discountRaw = 0n;
  const promotionBreakdown = [];
  for (const promotion of snapshot.promotions || []) {
    const discount = applyPromotionDiscount(subtotalRaw - discountRaw, promotion, snapshot.currency);
    discountRaw += discount;
    promotionBreakdown.push({
      promotionId: promotion.promotionId,
      name: promotion.name,
      code: promotion.code,
      discountAmount: toMoneyNumber(toMinorUnits(discount)),
    });
  }
  if (snapshot.appliedDiscountPercent) {
    const legacyDiscount = percentOf(subtotalRaw - discountRaw, toScaled(snapshot.appliedDiscountPercent));
    discountRaw += legacyDiscount;
  }

  const discountedSubtotal = subtotalRaw - discountRaw;
  const serviceChargeRaw = percentOf(discountedSubtotal, toScaled(snapshot.serviceChargePercent || 0));
  const discountFactor = subtotalRaw > 0n ? toScaled(discountedSubtotal) * 1_000_000n / subtotalRaw : 0n;
  const taxableComponents = {
    Energy: multiplyScaled(components.Energy, discountFactor),
    Time: multiplyScaled(components.Time, discountFactor),
    SessionFee: multiplyScaled(components.SessionFee, discountFactor),
    Parking: multiplyScaled(components.Parking, discountFactor),
    Idle: multiplyScaled(components.Idle, discountFactor),
    Subtotal: discountedSubtotal + serviceChargeRaw,
    ServiceCharge: serviceChargeRaw,
  };
  const taxes = snapshot.taxes?.length
    ? snapshot.taxes
    : snapshot.taxRatePercent > 0
      ? [{
          name: 'Configured tax',
          code: 'TARIFF-TAX',
          taxType: 'Custom',
          ratePercent: snapshot.taxRatePercent,
          taxInclusive: Boolean(snapshot.taxInclusive),
          appliesTo: [],
        }]
      : [];
  const taxResult = calculateTaxes(
    Object.fromEntries(Object.entries(taxableComponents).map(([name, value]) => [name, toMoneyNumber(value)])),
    taxes
  );
  const exclusiveTaxesRaw = toScaled(taxResult.exclusiveTaxAmount);
  const totalRaw = discountedSubtotal + serviceChargeRaw + exclusiveTaxesRaw;

  return {
    energyCost: toMoneyNumber(energyCostRaw),
    timeCost: toMoneyNumber(timeCostRaw),
    sessionStartFee: toMoneyNumber(startFeeRaw),
    fixedChargingFee: toMoneyNumber(fixedFeeRaw),
    parkingFee: toMoneyNumber(parkingFeeRaw),
    idleFee: toMoneyNumber(idleFeeRaw),
    subtotal: toMoneyNumber(subtotalRaw),
    minimumFeeAdjustment: toMoneyNumber(minimumFeeAdjustment),
    maximumFeeAdjustment: toMoneyNumber(maximumFeeAdjustment),
    discountAmount: toMoneyNumber(toMinorUnits(discountRaw)),
    appliedPromotions: promotionBreakdown,
    serviceCharge: toMoneyNumber(toMinorUnits(serviceChargeRaw)),
    taxes: taxResult.taxes,
    taxAmount: taxResult.taxAmount,
    totalAmount: toMoneyNumber(toMinorUnits(totalRaw)),
    currency: snapshot.currency || 'INR',
  };
}

export async function calculatePricing({
  organizationId,
  tariffId = null,
  connectorId = null,
  locationId = null,
  chargerId = null,
  evseId = null,
  fleetId = null,
  membershipTier = null,
  energyConsumedKwh = 0,
  durationMinutes = 0,
  parkingMinutes = 0,
  idleMinutes = 0,
  chargingAt = new Date(),
  promotionCodes = [],
}) {
  const context = {
    ...(await validateTariffContext({
      organizationId,
      connectorId,
      locationId,
      chargerId,
      evseId,
      atDate: chargingAt,
    })),
    fleetId,
    membershipTier,
  };

  const tariff = await resolveApplicableTariff({
    organizationId,
    locationId: context.locationId,
    chargerId: context.chargerId,
    evseId: context.evseId,
    connectorId: context.connectorId,
    fleetId,
    membershipTier,
    tariffId,
    atDate: chargingAt,
  });
  const snapshot = await buildTariffSnapshot(tariff, {
    atDate: chargingAt,
    locationId: context.locationId,
    fleetId,
    membershipTier,
    promotionCodes,
  });
  const breakdown = calculateSessionCost(snapshot, {
    energyConsumedKwh,
    durationMinutes,
    parkingMinutes,
    idleMinutes,
  });
  return { tariff: { _id: tariff._id, name: tariff.name, code: tariff.code, currency: tariff.currency }, snapshot, breakdown };
}

export async function previewTariffAssignment({ organizationId, connectorId, atDate = new Date() }) {
  const context = await validateTariffContext({ organizationId, connectorId, atDate });
  const assigned = await resolveTariffAssignment(context);
  const tariff = assigned?.tariff || await resolveApplicableTariff(context);
  return { tariff, assignment: assigned?.assignment || null };
}

export { resolveApplicableTariff, buildTariffSnapshot };
