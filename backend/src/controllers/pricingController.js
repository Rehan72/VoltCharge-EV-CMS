import mongoose from 'mongoose';
import {
  Charger,
  Connector,
  EVSE,
  Fleet,
  Location,
  Promotion,
  Tariff,
  TariffAssignment,
  TaxConfiguration,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { calculatePricing, previewTariffAssignment } from '../services/tariff-calculation.service.js';
import { recordAudit } from '../services/auditService.js';

const TARGET_MODELS = {
  Location,
  Charger,
  EVSE,
  Connector,
  Fleet,
};

function isOverlapping(leftStart, leftEnd, rightStart, rightEnd) {
  const leftFrom = new Date(leftStart || 0).getTime();
  const rightFrom = new Date(rightStart || 0).getTime();
  const leftTo = leftEnd ? new Date(leftEnd).getTime() : Number.POSITIVE_INFINITY;
  const rightTo = rightEnd ? new Date(rightEnd).getTime() : Number.POSITIVE_INFINITY;
  return leftFrom <= rightTo && rightFrom <= leftTo;
}

async function validateAssignment(input, organizationId) {
  const tariff = await Tariff.findOne({ _id: input.tariffId, organizationId });
  if (!tariff) throw new ApiError(404, 'Tariff not found for this organization');
  if (input.status === 'Active' && !['Active', 'Scheduled'].includes(tariff.status)) {
    throw new ApiError(409, 'Only active or scheduled tariffs can have active assignments');
  }
  if (input.scopeType === 'Membership') {
    if (!input.membershipTier) throw new ApiError(422, 'Membership tier is required');
  } else if (input.scopeType !== 'Organization') {
    if (!mongoose.isValidObjectId(input.targetId)) throw new ApiError(422, 'Invalid assignment target ID');
    const Model = TARGET_MODELS[input.scopeType];
    if (!Model || !await Model.exists({ _id: input.targetId, organizationId })) {
      throw new ApiError(404, `${input.scopeType} target not found for this organization`);
    }
  }
  const startsAt = new Date(input.effectiveFrom || Date.now());
  const endsAt = input.effectiveTo ? new Date(input.effectiveTo) : null;
  if (endsAt && startsAt > endsAt) throw new ApiError(422, 'Assignment end date must be on or after its start date');
  return { tariff, startsAt, endsAt };
}

async function assertNoAmbiguousAssignment(input, organizationId, excludeId = null) {
  if (input.status !== 'Active') return;
  const targetQuery = input.scopeType === 'Membership'
    ? { targetId: null, membershipTier: input.membershipTier || null }
    : { targetId: input.scopeType === 'Organization' ? null : input.targetId || null };
  const siblings = await TariffAssignment.find({
    organizationId,
    scopeType: input.scopeType,
    priority: input.priority ?? 100,
    status: 'Active',
    ...targetQuery,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  }).select('effectiveFrom effectiveTo').lean();
  if (siblings.some((assignment) =>
    isOverlapping(input.effectiveFrom || new Date(), input.effectiveTo, assignment.effectiveFrom, assignment.effectiveTo)
  )) {
    throw new ApiError(409, 'An active assignment with the same scope and priority overlaps these dates; choose a different priority to define precedence');
  }
}

export const listTariffAssignments = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.tenantId };
  if (req.params.id) filter.tariffId = req.params.id;
  if (req.query.scopeType) filter.scopeType = req.query.scopeType;
  if (req.query.status) filter.status = req.query.status;
  const assignments = await TariffAssignment.find(filter)
    .populate('tariffId', 'name code currency status')
    .sort({ priority: -1, createdAt: -1 })
    .lean();
  return ApiResponse.success(res, assignments);
});

export const getTariffAssignment = asyncHandler(async (req, res) => {
  const assignment = await TariffAssignment.findOne({ _id: req.params.id, organizationId: req.tenantId })
    .populate('tariffId', 'name code currency status')
    .lean();
  if (!assignment) throw new ApiError(404, 'Tariff assignment not found');
  return ApiResponse.success(res, assignment);
});

export const createTariffAssignment = asyncHandler(async (req, res) => {
  if (req.params.id && req.params.id !== String(req.body.tariffId)) {
    throw new ApiError(400, 'Route tariff ID does not match the assignment tariff ID');
  }
  const { startsAt, endsAt } = await validateAssignment(req.body, req.tenantId);
  await assertNoAmbiguousAssignment(req.body, req.tenantId);
  const assignment = await TariffAssignment.create({
    ...req.body,
    organizationId: req.tenantId,
    targetId: req.body.scopeType === 'Organization' || req.body.scopeType === 'Membership' ? null : req.body.targetId,
    membershipTier: req.body.scopeType === 'Membership' ? req.body.membershipTier : null,
    effectiveFrom: startsAt,
    effectiveTo: endsAt,
    createdBy: req.user._id,
  });
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TARIFF_ASSIGNED',
    resourceType: 'TariffAssignment',
    resourceId: assignment._id,
    details: { tariffId: assignment.tariffId, scopeType: assignment.scopeType, targetId: assignment.targetId },
  });
  return ApiResponse.success(res, assignment, 'Tariff assignment created', 201);
});

export const updateTariffAssignment = asyncHandler(async (req, res) => {
  const assignment = await TariffAssignment.findOne({ _id: req.params.id, organizationId: req.tenantId });
  if (!assignment) throw new ApiError(404, 'Tariff assignment not found');
  const candidate = {
    tariffId: assignment.tariffId,
    scopeType: assignment.scopeType,
    targetId: assignment.targetId,
    membershipTier: assignment.membershipTier,
    priority: assignment.priority,
    effectiveFrom: assignment.effectiveFrom,
    effectiveTo: assignment.effectiveTo,
    status: assignment.status,
    ...req.body,
  };
  const { startsAt, endsAt } = await validateAssignment(candidate, req.tenantId);
  await assertNoAmbiguousAssignment(candidate, req.tenantId, assignment._id);
  Object.assign(assignment, req.body, { effectiveFrom: startsAt, effectiveTo: endsAt, updatedBy: req.user._id });
  await assignment.save();
  return ApiResponse.success(res, assignment, 'Tariff assignment updated');
});

export const deleteTariffAssignment = asyncHandler(async (req, res) => {
  const assignment = await TariffAssignment.findOneAndDelete({ _id: req.params.id, organizationId: req.tenantId });
  if (!assignment) throw new ApiError(404, 'Tariff assignment not found');
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TARIFF_ASSIGNMENT_DELETED',
    resourceType: 'TariffAssignment',
    resourceId: assignment._id,
  });
  return ApiResponse.success(res, null, 'Tariff assignment deleted');
});

export const previewAssignment = asyncHandler(async (req, res) => {
  const atDate = req.body.atDate ? new Date(req.body.atDate) : new Date();
  const result = await previewTariffAssignment({
    organizationId: req.tenantId,
    connectorId: req.body.connectorId,
    atDate,
  });
  return ApiResponse.success(res, {
    tariff: {
      _id: result.tariff._id,
      name: result.tariff.name,
      code: result.tariff.code,
      currency: result.tariff.currency,
      status: result.tariff.status,
    },
    assignment: result.assignment,
    resolvedAt: atDate,
  });
});

async function validatePromotionReferences(input, organizationId) {
  if (input.organizationIds?.some((id) => id !== String(organizationId))) {
    throw new ApiError(403, 'Promotions cannot target organizations outside the current tenant');
  }
  const checks = [
    [Location, input.locationIds],
    [Tariff, input.tariffIds],
    [Fleet, input.fleetIds],
  ];
  for (const [Model, ids] of checks) {
    if (!ids?.length) continue;
    const validCount = await Model.countDocuments({ organizationId, _id: { $in: ids } });
    if (validCount !== new Set(ids.map(String)).size) {
      throw new ApiError(422, 'Promotion contains a location, tariff, or fleet outside this organization');
    }
  }
}

export const listPromotions = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.tenantId };
  if (req.query.status) filter.status = req.query.status;
  const promotions = await Promotion.find(filter).sort({ createdAt: -1 }).lean();
  return ApiResponse.success(res, promotions);
});

export const getPromotion = asyncHandler(async (req, res) => {
  const promotion = await Promotion.findOne({ _id: req.params.id, organizationId: req.tenantId }).lean();
  if (!promotion) throw new ApiError(404, 'Promotion not found');
  return ApiResponse.success(res, promotion);
});

export const createPromotion = asyncHandler(async (req, res) => {
  await validatePromotionReferences(req.body, req.tenantId);
  const promotion = await Promotion.create({
    ...req.body,
    organizationIds: req.body.organizationIds?.length ? req.body.organizationIds : [req.tenantId],
    organizationId: req.tenantId,
    createdBy: req.user._id,
  });
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'PROMOTION_CREATED',
    resourceType: 'Promotion',
    resourceId: promotion._id,
    details: { code: promotion.code },
  });
  return ApiResponse.success(res, promotion, 'Promotion created', 201);
});

export const updatePromotion = asyncHandler(async (req, res) => {
  const promotion = await Promotion.findOne({ _id: req.params.id, organizationId: req.tenantId });
  if (!promotion) throw new ApiError(404, 'Promotion not found');
  const candidate = { ...promotion.toObject(), ...req.body };
  if (candidate.discountType === 'Percentage' && candidate.value > 100) throw new ApiError(422, 'Percentage discount cannot exceed 100');
  if (candidate.expiresAt && new Date(candidate.startsAt) > new Date(candidate.expiresAt)) {
    throw new ApiError(422, 'Promotion expiry must be on or after its start date');
  }
  if (!candidate.code && !candidate.fleetIds.length && !candidate.membershipTiers.length) {
    throw new ApiError(422, 'A promotion needs a code or eligible fleet/membership tiers');
  }
  await validatePromotionReferences(candidate, req.tenantId);
  Object.assign(promotion, req.body, { updatedBy: req.user._id });
  await promotion.save();
  return ApiResponse.success(res, promotion, 'Promotion updated');
});

export const deletePromotion = asyncHandler(async (req, res) => {
  const deleted = await Promotion.findOneAndDelete({ _id: req.params.id, organizationId: req.tenantId });
  if (!deleted) throw new ApiError(404, 'Promotion not found');
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'PROMOTION_DELETED',
    resourceType: 'Promotion',
    resourceId: deleted._id,
  });
  return ApiResponse.success(res, null, 'Promotion deleted');
});

export const listTaxConfigurations = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.tenantId };
  if (req.query.status) filter.status = req.query.status;
  return ApiResponse.success(res, await TaxConfiguration.find(filter).sort({ priority: 1, createdAt: -1 }).lean());
});

export const getTaxConfiguration = asyncHandler(async (req, res) => {
  const tax = await TaxConfiguration.findOne({ _id: req.params.id, organizationId: req.tenantId }).lean();
  if (!tax) throw new ApiError(404, 'Tax configuration not found');
  return ApiResponse.success(res, tax);
});

export const createTaxConfiguration = asyncHandler(async (req, res) => {
  const tax = await TaxConfiguration.create({
    ...req.body,
    organizationId: req.tenantId,
    createdBy: req.user._id,
  });
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TAX_CONFIGURATION_CREATED',
    resourceType: 'TaxConfiguration',
    resourceId: tax._id,
    details: { code: tax.code, ratePercent: tax.ratePercent },
  });
  return ApiResponse.success(res, tax, 'Tax configuration created', 201);
});

export const updateTaxConfiguration = asyncHandler(async (req, res) => {
  const tax = await TaxConfiguration.findOne({ _id: req.params.id, organizationId: req.tenantId });
  if (!tax) throw new ApiError(404, 'Tax configuration not found');
  const candidate = { ...tax.toObject(), ...req.body };
  if (candidate.effectiveTo && new Date(candidate.effectiveFrom) > new Date(candidate.effectiveTo)) {
    throw new ApiError(422, 'Tax end date must be on or after its start date');
  }
  Object.assign(tax, req.body, { updatedBy: req.user._id });
  await tax.save();
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TAX_CONFIGURATION_UPDATED',
    resourceType: 'TaxConfiguration',
    resourceId: tax._id,
  });
  return ApiResponse.success(res, tax, 'Tax configuration updated');
});

export const deleteTaxConfiguration = asyncHandler(async (req, res) => {
  const tax = await TaxConfiguration.findOne({ _id: req.params.id, organizationId: req.tenantId });
  if (!tax) throw new ApiError(404, 'Tax configuration not found');
  const referenced = await Tariff.exists({ organizationId: req.tenantId, taxConfigurationIds: tax._id });
  if (referenced) throw new ApiError(409, 'Tax configuration is used by a tariff; remove the reference or deactivate it instead');
  await tax.deleteOne();
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'TAX_CONFIGURATION_DELETED',
    resourceType: 'TaxConfiguration',
    resourceId: tax._id,
  });
  return ApiResponse.success(res, null, 'Tax configuration deleted');
});

export const calculatePricingEstimate = asyncHandler(async (req, res) => {
  const result = await calculatePricing({
    organizationId: req.tenantId,
    ...req.body,
    chargingAt: req.body.chargingAt ? new Date(req.body.chargingAt) : new Date(),
  });
  return ApiResponse.success(res, result);
});
