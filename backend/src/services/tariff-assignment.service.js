import { Charger, Connector, EVSE, Location, Tariff, TariffAssignment } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

const specificity = {
  Connector: 6,
  EVSE: 5,
  Charger: 4,
  Location: 3,
  Fleet: 2,
  Membership: 1,
  Organization: 0,
};

function targetIdFor(scopeType, context) {
  if (scopeType === 'Membership') return context.membershipTier || null;
  if (scopeType === 'Organization') return null;
  return context[`${scopeType.toLowerCase()}Id`] || null;
}

export async function validateTariffContext({
  organizationId,
  connectorId = null,
  evseId = null,
  chargerId = null,
  locationId = null,
  atDate = new Date(),
}) {
  let connector = null;
  let evse = null;
  let charger = null;
  let location = null;
  if (connectorId) {
    connector = await Connector.findOne({ _id: connectorId, organizationId }).lean();
    if (!connector) throw new ApiError(404, 'Connector not found for this organization');
    [evse, charger, location] = await Promise.all([
      EVSE.findOne({ _id: connector.evseId, organizationId }).lean(),
      Charger.findOne({ _id: connector.chargerId, organizationId }).lean(),
      Location.findOne({ _id: connector.locationId, organizationId }).lean(),
    ]);
  } else {
    if (evseId) {
      evse = await EVSE.findOne({ _id: evseId, organizationId }).lean();
      if (!evse) throw new ApiError(404, 'EVSE not found for this organization');
      if (chargerId && String(chargerId) !== String(evse.chargerId)) throw new ApiError(400, 'Selected EVSE does not belong to the selected charger');
      chargerId = evse.chargerId;
      locationId = evse.locationId;
    }
    if (chargerId) {
      charger = await Charger.findOne({ _id: chargerId, organizationId }).lean();
      if (!charger) throw new ApiError(404, 'Charger not found for this organization');
      if (locationId && String(locationId) !== String(charger.locationId)) throw new ApiError(400, 'Selected charger does not belong to the selected location');
      locationId = charger.locationId;
    }
    if (locationId) {
      location = await Location.findOne({ _id: locationId, organizationId }).lean();
      if (!location) throw new ApiError(404, 'Location not found for this organization');
    }
    return {
      organizationId,
      connectorId,
      evseId: evse?._id || evseId,
      chargerId: charger?._id || chargerId,
      locationId: location?._id || locationId,
      chargerType: charger?.chargerType,
      atDate,
    };
  }
  if (!evse || !charger || !location) throw new ApiError(409, 'Connector infrastructure hierarchy is incomplete');

  return {
    organizationId,
    connectorId: connector._id,
    evseId: evse._id,
    chargerId: charger._id,
    locationId: location._id,
    chargerType: charger.chargerType,
    connectorStandard: connector.standard,
    atDate,
  };
}

export async function resolveTariffAssignment(context) {
  const { organizationId, atDate = new Date() } = context;
  const assignments = await TariffAssignment.find({
    organizationId,
    status: 'Active',
    effectiveFrom: { $lte: atDate },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gte: atDate } }],
  })
    .populate({
      path: 'tariffId',
      match: {
        organizationId,
        status: { $in: ['Active', 'Scheduled'] },
        effectiveFrom: { $lte: atDate },
        $or: [{ effectiveTo: null }, { effectiveTo: { $gte: atDate } }],
      },
    })
    .lean();

  const matches = assignments.filter((assignment) => {
    if (!assignment.tariffId) return false;
    if (assignment.scopeType === 'Organization') return true;
    const target = targetIdFor(assignment.scopeType, context);
    if (assignment.scopeType === 'Membership') return assignment.membershipTier === target;
    return target && assignment.targetId?.toString() === target.toString();
  });

  matches.sort((left, right) =>
    specificity[right.scopeType] - specificity[left.scopeType] ||
    right.priority - left.priority ||
    String(left._id).localeCompare(String(right._id))
  );
  return matches[0] ? { assignment: matches[0], tariff: matches[0].tariffId } : null;
}

export async function resolveAssignedTariff(context) {
  const resolved = await resolveTariffAssignment(context);
  return resolved?.tariff || null;
}

export async function assertTariffCompatible(tariff, context) {
  if (tariff.applicableChargerTypes?.length && context.chargerType && !tariff.applicableChargerTypes.includes(context.chargerType)) {
    throw new ApiError(409, 'Tariff is not applicable to this charger type');
  }
  if (tariff.applicableConnectors?.length && context.connectorStandard && !tariff.applicableConnectors.includes(context.connectorStandard)) {
    throw new ApiError(409, 'Tariff is not applicable to this connector type');
  }
}

export { specificity };
