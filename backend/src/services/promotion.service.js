import { Promotion, PromotionRedemption } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

export async function resolvePromotions({
  organizationId,
  codes = [],
  atDate = new Date(),
  locationId = null,
  tariffId = null,
  fleetId = null,
  membershipTier = null,
}) {
  const normalizedCodes = [...new Set(codes.map((code) => String(code).trim().toUpperCase()).filter(Boolean))];
  const activeDateFilter = {
    organizationId,
    status: 'Active',
    startsAt: { $lte: atDate },
    $or: [{ expiresAt: null }, { expiresAt: { $gte: atDate } }],
  };
  const codePromotions = normalizedCodes.length
    ? await Promotion.find({ ...activeDateFilter, code: { $in: normalizedCodes } }).lean()
    : [];
  if (codePromotions.length !== normalizedCodes.length) {
    throw new ApiError(400, 'One or more promotion codes are invalid, inactive, or outside their effective dates.');
  }

  const automatic = await Promotion.find({ ...activeDateFilter, code: null }).lean();
  const automaticPromotions = automatic.filter((promotion) => {
    const matchesFleet = promotion.fleetIds?.length && promotion.fleetIds.some((id) => id.toString() === String(fleetId));
    const matchesMembership = promotion.membershipTiers?.length && promotion.membershipTiers.includes(membershipTier);
    return Boolean(matchesFleet || matchesMembership);
  });
  const promotions = [...codePromotions, ...automaticPromotions];

  return promotions.map((promotion) => {
    if (promotion.organizationIds?.length &&
        !promotion.organizationIds.some((id) => id.toString() === String(organizationId))) {
      throw new ApiError(400, `Promotion '${promotion.code}' is not valid for this organization.`);
    }
    if (promotion.usageLimit !== null && promotion.usageCount >= promotion.usageLimit) {
      throw new ApiError(409, `Promotion '${promotion.code}' has reached its usage limit.`);
    }
    if (promotion.locationIds.length && !promotion.locationIds.some((id) => id.toString() === String(locationId))) {
      throw new ApiError(400, `Promotion '${promotion.code}' is not valid at this location.`);
    }
    if (promotion.tariffIds.length && !promotion.tariffIds.some((id) => id.toString() === String(tariffId))) {
      throw new ApiError(400, `Promotion '${promotion.code}' is not valid for this tariff.`);
    }
    if (promotion.fleetIds.length && !promotion.fleetIds.some((id) => id.toString() === String(fleetId))) {
      throw new ApiError(400, `Promotion '${promotion.code}' is not valid for this fleet.`);
    }
    if (promotion.membershipTiers.length && !promotion.membershipTiers.includes(membershipTier)) {
      throw new ApiError(400, `Promotion '${promotion.code}' is not valid for this membership tier.`);
    }
    return promotion;
  });
}

export async function reservePromotionUsage({ organizationId, sessionId, promotions, atDate = new Date() }) {
  const reservedIds = [];
  try {
    for (const promotion of promotions || []) {
      const updated = await Promotion.findOneAndUpdate(
        {
          _id: promotion.promotionId,
          organizationId,
          status: 'Active',
          startsAt: { $lte: atDate },
          $and: [
            { $or: [{ expiresAt: null }, { expiresAt: { $gte: atDate } }] },
            { $or: [{ usageLimit: null }, { $expr: { $lt: ['$usageCount', '$usageLimit'] } }] },
          ],
        },
        { $inc: { usageCount: 1 } },
        { new: true }
      );
      if (!updated) throw new ApiError(409, `Promotion '${promotion.code}' is no longer available`);
      try {
        await PromotionRedemption.create({
          organizationId,
          promotionId: updated._id,
          chargingSessionId: sessionId,
        });
      } catch (error) {
        await Promotion.updateOne({ _id: updated._id, organizationId, usageCount: { $gt: 0 } }, { $inc: { usageCount: -1 } });
        throw error;
      }
      reservedIds.push(updated._id);
    }
  } catch (error) {
    await releasePromotionReservations({ organizationId, sessionId });
    throw error;
  }
  return reservedIds;
}

export async function consumePromotionReservations({ organizationId, sessionId }) {
  await PromotionRedemption.updateMany(
    { organizationId, chargingSessionId: sessionId, status: 'Reserved' },
    { $set: { status: 'Consumed', consumedAt: new Date() } }
  );
}

export async function releasePromotionReservations({ organizationId, sessionId }) {
  const reservations = await PromotionRedemption.find({
    organizationId,
    chargingSessionId: sessionId,
    status: 'Reserved',
  }).lean();
  for (const reservation of reservations) {
    const released = await PromotionRedemption.findOneAndUpdate(
      { _id: reservation._id, status: 'Reserved' },
      { $set: { status: 'Released', releasedAt: new Date() } },
      { new: true }
    );
    if (!released) continue;
    await Promotion.updateOne(
      { _id: reservation.promotionId, organizationId, usageCount: { $gt: 0 } },
      { $inc: { usageCount: -1 } }
    );
  }
}
