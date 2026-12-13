import { Router } from 'express';
import { Promotion, Tariff, TariffRule } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildSearchFilter, parsePagination } from '../../utils/queryHelpers.js';
import { authenticate, enforceTenant, requirePermission, validate } from '../../middleware/index.js';
import { PERMISSIONS } from '../../constants/roles.js';
import { tariffValidator } from '@voltcharge/shared-validators';
import { buildTariffSnapshot, calculateSessionCost } from '../../services/tariffEngine.js';

export const tariffRouter = Router();
tariffRouter.use(authenticate, enforceTenant);

tariffRouter.get(
  '/tariffs',
  requirePermission(PERMISSIONS.TARIFFS_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const filter: any = { organizationId: req.tenantId };
    if (req.query.status) filter.status = req.query.status;
    const sf = buildSearchFilter(req.query.search, ['name', 'code']);
    if (sf) Object.assign(filter, sf);

    const [tariffs, total] = await Promise.all([
      Tariff.find(filter)
        .populate('locationId', 'name siteId')
        .populate('chargerId', 'name chargerId')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Tariff.countDocuments(filter),
    ]);

    const rules = await TariffRule.find({
      organizationId: req.tenantId,
      tariffId: { $in: tariffs.map((t) => t._id) },
    }).lean();

    const enriched = tariffs.map((t) => ({
      ...t,
      rules: rules.filter((r) => r.tariffId.toString() === t._id.toString()),
    }));
    return ApiResponse.paginated(res, enriched, total, page, limit);
  })
);

tariffRouter.post(
  '/tariffs',
  requirePermission(PERMISSIONS.TARIFFS_MANAGE),
  validate(tariffValidator),
  asyncHandler(async (req: any, res) => {
    if (req.body.isDefault) {
      await Tariff.updateMany({ organizationId: req.tenantId, isDefault: true }, { isDefault: false });
    }
    const tariff = await Tariff.create({ ...req.body, organizationId: req.tenantId });
    return ApiResponse.success(res, tariff, 'Tariff created', 201);
  })
);

tariffRouter.patch(
  '/tariffs/:id',
  requirePermission(PERMISSIONS.TARIFFS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const tariff = await Tariff.findOne({ _id: req.params.id, organizationId: req.tenantId });
    if (!tariff) throw new ApiError(404, 'Tariff not found');
    Object.assign(tariff, req.body, { version: (tariff.version || 1) + 1 });
    await tariff.save();
    return ApiResponse.success(res, tariff, 'Tariff updated (version incremented)');
  })
);

tariffRouter.delete(
  '/tariffs/:id',
  requirePermission(PERMISSIONS.TARIFFS_MANAGE),
  asyncHandler(async (req: any, res) => {
    await Tariff.findOneAndDelete({ _id: req.params.id, organizationId: req.tenantId });
    await TariffRule.deleteMany({ organizationId: req.tenantId, tariffId: req.params.id });
    return ApiResponse.success(res, null, 'Tariff deleted');
  })
);

tariffRouter.post(
  '/tariffs/rules',
  requirePermission(PERMISSIONS.TARIFFS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const rule = await TariffRule.create({ ...req.body, organizationId: req.tenantId });
    return ApiResponse.success(res, rule, 'Rule created', 201);
  })
);

tariffRouter.post(
  '/tariffs/preview',
  requirePermission(PERMISSIONS.TARIFFS_VIEW),
  asyncHandler(async (req: any, res) => {
    const { tariffId, energyConsumedKwh = 20, durationMinutes = 30, idleMinutes = 0 } = req.body;
    const tariff = await Tariff.findOne({ _id: tariffId, organizationId: req.tenantId });
    if (!tariff) throw new ApiError(404, 'Tariff not found');
    const snapshot = await buildTariffSnapshot(tariff);
    const breakdown = calculateSessionCost(snapshot, { energyConsumedKwh, durationMinutes, idleMinutes });
    return ApiResponse.success(res, { snapshot, breakdown });
  })
);

tariffRouter.get(
  '/promotions',
  requirePermission(PERMISSIONS.TARIFFS_VIEW),
  asyncHandler(async (req: any, res) => {
    const items = await Promotion.find({ organizationId: req.tenantId }).sort({ createdAt: -1 }).lean();
    return ApiResponse.success(res, items);
  })
);

tariffRouter.post(
  '/promotions',
  requirePermission(PERMISSIONS.PROMOTIONS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const promo = await Promotion.create({ ...req.body, organizationId: req.tenantId });
    return ApiResponse.success(res, promo, 'Promotion created', 201);
  })
);
