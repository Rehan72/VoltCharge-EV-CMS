import { Router } from 'express';
import {
  AuditLog,
  Charger,
  ChargingSession,
  Driver,
  EnergyRecord,
  Fleet,
  Invoice,
  MaintenanceTicket,
  Notification,
  Organization,
  Payment,
  RFIDCard,
  Role,
  SubscriptionPlan,
  User,
  Vehicle,
  Wallet,
  WalletTransaction,
  WorkOrder,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildSearchFilter, parsePagination } from '../../utils/queryHelpers.js';
import {
  authenticate,
  authorizeRoles,
  enforceTenant,
  requirePermission,
} from '../../middleware/index.js';
import { PERMISSIONS, ROLE_PERMISSIONS, ROLES } from '../../constants/roles.js';
import { processRefund, topUpWallet, verifyWebhookSignature } from '../../services/billingService.js';
import { getAnalyticsReport, getDashboardOverview } from '../../services/analyticsService.js';

export const platformRouter = Router();

/* ===================== WEBHOOK (HMAC SIGNATURE VERIFIED, NO JWT) ===================== */
platformRouter.post(
  '/payments/webhook',
  asyncHandler(async (req, res) => {
    const signature = req.headers['x-voltcharge-signature'] as string | undefined;
    const rawBody = JSON.stringify(req.body || {});
    if (!verifyWebhookSignature(rawBody, signature)) {
      throw new ApiError(401, 'Invalid webhook HMAC signature');
    }

    const { gatewayPaymentId, status, failureReason } = req.body;
    const payment = await Payment.findOne({ gatewayPaymentId });
    if (!payment) throw new ApiError(404, 'Payment not found');

    if (['Captured', 'Failed', 'Authorized'].includes(status)) {
      payment.status = status;
      payment.failureReason = failureReason || null;
      payment.webhookVerified = true;
      await payment.save();
    }

    return ApiResponse.success(res, payment, 'Webhook processed');
  })
);

platformRouter.use(authenticate, enforceTenant);

/* ===================== DASHBOARD & ANALYTICS ===================== */
platformRouter.get(
  '/dashboard/overview',
  requirePermission(PERMISSIONS.DASHBOARD_VIEW),
  asyncHandler(async (req: any, res) => {
    const data = await getDashboardOverview(req.tenantId, {
      locationIds: req.locationScopeIds,
      fleetId: req.fleetScopeId,
      driverId: req.driverScopeId,
    });
    return ApiResponse.success(res, data);
  })
);

platformRouter.get(
  '/dashboard/analytics',
  requirePermission(PERMISSIONS.ANALYTICS_VIEW),
  asyncHandler(async (req: any, res) => {
    const period = String(req.query.period || 'daily');
    const days = Math.min(365, Math.max(1, parseInt(req.query.days, 10) || 30));
    const data = await getAnalyticsReport(req.tenantId, { period, days });
    return ApiResponse.success(res, data);
  })
);

/* ===================== DRIVERS, FLEETS, VEHICLES, RFID ===================== */
platformRouter.get(
  '/drivers',
  requirePermission(PERMISSIONS.DRIVERS_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const filter: any = { organizationId: req.tenantId };
    if (req.fleetScopeId) filter.fleetId = req.fleetScopeId;
    const sf = buildSearchFilter(req.query.search, ['name', 'driverCode', 'email', 'phone']);
    if (sf) Object.assign(filter, sf);

    const [drivers, total] = await Promise.all([
      Driver.find(filter).populate('fleetId', 'name code').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Driver.countDocuments(filter),
    ]);
    const ids = drivers.map((d) => d._id);
    const [vehicles, rfids, wallets] = await Promise.all([
      Vehicle.find({ organizationId: req.tenantId, driverId: { $in: ids } }).lean(),
      RFIDCard.find({ organizationId: req.tenantId, driverId: { $in: ids } }).lean(),
      Wallet.find({ organizationId: req.tenantId, driverId: { $in: ids } }).lean(),
    ]);
    const enriched = drivers.map((d) => ({
      ...d,
      vehicles: vehicles.filter((v) => v.driverId.toString() === d._id.toString()),
      rfidCards: rfids.filter((r) => r.driverId?.toString() === d._id.toString()),
      wallet: wallets.find((w) => w.driverId?.toString() === d._id.toString()) || null,
    }));
    return ApiResponse.paginated(res, enriched, total, page, limit);
  })
);

platformRouter.post(
  '/drivers',
  requirePermission(PERMISSIONS.DRIVERS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const driver = await Driver.create({
      ...req.body,
      organizationId: req.tenantId,
      driverCode: req.body.driverCode || `DRV-${Date.now().toString(36).toUpperCase()}`,
    });
    await Wallet.create({
      organizationId: req.tenantId,
      driverId: driver._id,
      balance: 500,
      currency: req.organization?.defaultCurrency || 'INR',
    });
    return ApiResponse.success(res, driver, 'Driver created', 201);
  })
);

platformRouter.get(
  '/fleets',
  requirePermission(PERMISSIONS.FLEETS_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const filter: any = { organizationId: req.tenantId };
    if (req.fleetScopeId) filter._id = req.fleetScopeId;
    const [fleets, total] = await Promise.all([
      Fleet.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Fleet.countDocuments(filter),
    ]);
    const fIds = fleets.map((f) => f._id);
    const [drivers, vehicles, agg] = await Promise.all([
      Driver.find({ organizationId: req.tenantId, fleetId: { $in: fIds } }).select('fleetId').lean(),
      Vehicle.find({ organizationId: req.tenantId, fleetId: { $in: fIds } }).select('fleetId').lean(),
      ChargingSession.aggregate([
        { $match: { organizationId: req.tenantId, fleetId: { $in: fIds }, status: 'Completed' } },
        {
          $group: {
            _id: '$fleetId',
            totalEnergyKwh: { $sum: '$energyConsumedKwh' },
            totalSpend: { $sum: '$costBreakdown.totalAmount' },
            totalSessions: { $sum: 1 },
          },
        },
      ]),
    ]);

    const enriched = fleets.map((f) => {
      const st = agg.find((s) => s._id.toString() === f._id.toString()) || {
        totalEnergyKwh: 0,
        totalSpend: 0,
        totalSessions: 0,
      };
      return {
        ...f,
        driverCount: drivers.filter((d) => d.fleetId?.toString() === f._id.toString()).length,
        vehicleCount: vehicles.filter((v) => v.fleetId?.toString() === f._id.toString()).length,
        analytics: {
          totalEnergyKwh: Math.round(st.totalEnergyKwh * 100) / 100,
          totalSpend: Math.round(st.totalSpend * 100) / 100,
          totalSessions: st.totalSessions,
        },
      };
    });
    return ApiResponse.paginated(res, enriched, total, page, limit);
  })
);

platformRouter.post(
  '/fleets',
  requirePermission(PERMISSIONS.FLEETS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const fleet = await Fleet.create({ ...req.body, organizationId: req.tenantId });
    await Wallet.create({
      organizationId: req.tenantId,
      fleetId: fleet._id,
      balance: 25000,
      currency: req.organization?.defaultCurrency || 'INR',
    });
    return ApiResponse.success(res, fleet, 'Fleet created', 201);
  })
);

platformRouter.get(
  '/vehicles',
  requirePermission(PERMISSIONS.DRIVERS_VIEW),
  asyncHandler(async (req: any, res) => {
    const filter: any = { organizationId: req.tenantId };
    if (req.driverScopeId) filter.driverId = req.driverScopeId;
    const items = await Vehicle.find(filter)
      .populate('driverId', 'name driverCode')
      .populate('fleetId', 'name code')
      .lean();
    return ApiResponse.success(res, items);
  })
);

platformRouter.post(
  '/vehicles',
  requirePermission(PERMISSIONS.DRIVERS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const v = await Vehicle.create({ ...req.body, organizationId: req.tenantId });
    return ApiResponse.success(res, v, 'Vehicle registered', 201);
  })
);

platformRouter.get(
  '/rfid-cards',
  requirePermission(PERMISSIONS.DRIVERS_VIEW),
  asyncHandler(async (req: any, res) => {
    const filter: any = { organizationId: req.tenantId };
    if (req.driverScopeId) filter.driverId = req.driverScopeId;
    const items = await RFIDCard.find(filter).populate('driverId', 'name driverCode').lean();
    return ApiResponse.success(res, items);
  })
);

platformRouter.post(
  '/rfid-cards',
  requirePermission(PERMISSIONS.DRIVERS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const card = await RFIDCard.create({ ...req.body, organizationId: req.tenantId });
    return ApiResponse.success(res, card, 'RFID issued', 201);
  })
);

platformRouter.patch(
  '/rfid-cards/:id',
  requirePermission(PERMISSIONS.DRIVERS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const card = await RFIDCard.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.tenantId },
      req.body,
      { new: true }
    );
    if (!card) throw new ApiError(404, 'RFID card not found');
    return ApiResponse.success(res, card, 'RFID updated');
  })
);

/* ===================== BILLING, TRANSACTIONS, INVOICES, SUBSCRIPTIONS ===================== */
platformRouter.get(
  '/transactions',
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const filter: any = { organizationId: req.tenantId };
    if (req.driverScopeId) filter.driverId = req.driverScopeId;
    if (req.query.status) filter.status = req.query.status;

    const [items, total] = await Promise.all([
      WalletTransaction.find(filter)
        .populate('driverId', 'name driverCode')
        .populate('fleetId', 'name code')
        .populate('paymentId', 'status refundedAmount gatewayPaymentId')
        .populate('invoiceId', 'invoiceNumber status')
        .sort({ processedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      WalletTransaction.countDocuments(filter),
    ]);
    return ApiResponse.paginated(res, items, total, page, limit);
  })
);

platformRouter.get(
  '/payments',
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const [items, total] = await Promise.all([
      Payment.find({ organizationId: req.tenantId })
        .populate('driverId', 'name driverCode')
        .populate('sessionId', 'sessionId')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Payment.countDocuments({ organizationId: req.tenantId }),
    ]);
    return ApiResponse.paginated(res, items, total, page, limit);
  })
);

platformRouter.post(
  '/payments/:id/refund',
  requirePermission(PERMISSIONS.REFUNDS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const result = await processRefund({
      organizationId: req.tenantId,
      paymentId: req.params.id,
      amount: req.body.amount,
      reason: req.body.reason,
    });
    return ApiResponse.success(res, result, 'Refund processed');
  })
);

platformRouter.get(
  '/invoices',
  requirePermission(PERMISSIONS.INVOICES_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const filter: any = { organizationId: req.tenantId };
    if (req.driverScopeId) filter.driverId = req.driverScopeId;
    const [items, total] = await Promise.all([
      Invoice.find(filter)
        .populate('driverId', 'name email')
        .populate('fleetId', 'name companyName')
        .sort({ issuedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Invoice.countDocuments(filter),
    ]);
    return ApiResponse.paginated(res, items, total, page, limit);
  })
);

platformRouter.get(
  '/invoices/:id',
  requirePermission(PERMISSIONS.INVOICES_VIEW),
  asyncHandler(async (req: any, res) => {
    const inv = await Invoice.findOne({ _id: req.params.id, organizationId: req.tenantId })
      .populate('organizationId', 'name code address taxId')
      .populate('driverId', 'name email phone')
      .populate('fleetId', 'name companyName contactEmail')
      .lean();
    if (!inv) throw new ApiError(404, 'Invoice not found');
    return ApiResponse.success(res, inv);
  })
);

platformRouter.get(
  '/wallets',
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  asyncHandler(async (req: any, res) => {
    const filter: any = { organizationId: req.tenantId };
    if (req.driverScopeId) filter.driverId = req.driverScopeId;
    const wallets = await Wallet.find(filter)
      .populate('driverId', 'name driverCode email')
      .populate('fleetId', 'name code')
      .lean();
    return ApiResponse.success(res, wallets);
  })
);

platformRouter.post(
  '/wallets/:id/top-up',
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  asyncHandler(async (req: any, res) => {
    const result = await topUpWallet({
      organizationId: req.tenantId,
      walletId: req.params.id,
      amount: Number(req.body.amount),
      method: req.body.method || 'UPI',
    });
    return ApiResponse.success(res, result, 'Wallet topped up');
  })
);

platformRouter.get(
  '/subscriptions',
  requirePermission(PERMISSIONS.SETTINGS_VIEW),
  asyncHandler(async (_req, res) => {
    const plans = await SubscriptionPlan.find({ isActive: true }).sort({ monthlyPrice: 1 }).lean();
    return ApiResponse.success(res, plans);
  })
);

/* ===================== MAINTENANCE, ENERGY, NOTIFICATIONS, SETTINGS ===================== */
platformRouter.get(
  '/maintenance/tickets',
  requirePermission(PERMISSIONS.MAINTENANCE_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const [items, total] = await Promise.all([
      MaintenanceTicket.find({ organizationId: req.tenantId })
        .populate('locationId', 'name siteId')
        .populate('chargerId', 'name chargerId status')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      MaintenanceTicket.countDocuments({ organizationId: req.tenantId }),
    ]);
    return ApiResponse.paginated(res, items, total, page, limit);
  })
);

platformRouter.post(
  '/maintenance/tickets',
  requirePermission(PERMISSIONS.MAINTENANCE_MANAGE),
  asyncHandler(async (req: any, res) => {
    const t = await MaintenanceTicket.create({
      ...req.body,
      organizationId: req.tenantId,
      ticketNumber: `TKT-${Date.now().toString(36).toUpperCase()}`,
      reportedBy: req.user._id,
    });
    return ApiResponse.success(res, t, 'Ticket created', 201);
  })
);

platformRouter.patch(
  '/maintenance/tickets/:id',
  requirePermission(PERMISSIONS.MAINTENANCE_MANAGE),
  asyncHandler(async (req: any, res) => {
    const t = await MaintenanceTicket.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.tenantId },
      req.body,
      { new: true }
    );
    if (!t) throw new ApiError(404, 'Ticket not found');
    return ApiResponse.success(res, t, 'Ticket updated');
  })
);

platformRouter.get(
  '/maintenance/work-orders',
  requirePermission(PERMISSIONS.MAINTENANCE_VIEW),
  asyncHandler(async (req: any, res) => {
    const items = await WorkOrder.find({ organizationId: req.tenantId })
      .populate('locationId', 'name siteId')
      .populate('chargerId', 'name chargerId')
      .sort({ scheduledDate: -1 })
      .lean();
    return ApiResponse.success(res, items);
  })
);

platformRouter.get(
  '/energy',
  requirePermission(PERMISSIONS.ENERGY_VIEW),
  asyncHandler(async (req: any, res) => {
    const readings = await EnergyRecord.find({ organizationId: req.tenantId })
      .populate('locationId', 'name siteId gridCapacityKw solarCapacityKw')
      .populate('chargerId', 'name chargerId')
      .sort({ timestamp: -1 })
      .limit(60)
      .lean();

    const summary = readings.reduce(
      (acc, r) => {
        acc.currentActivePowerKw += r.activePowerKw || 0;
        acc.totalGridImportKw += r.gridImportKw || 0;
        acc.totalSolarKw += r.solarGenerationKw || 0;
        return acc;
      },
      { currentActivePowerKw: 0, totalGridImportKw: 0, totalSolarKw: 0 }
    );
    return ApiResponse.success(res, {
      summary: {
        ...summary,
        renewableSharePercent:
          summary.totalGridImportKw + summary.totalSolarKw > 0
            ? Math.round((summary.totalSolarKw / (summary.totalGridImportKw + summary.totalSolarKw)) * 1000) / 10
            : 0,
      },
      readings: readings.reverse(),
    });
  })
);

platformRouter.get(
  '/notifications',
  asyncHandler(async (req: any, res) => {
    const items = await Notification.find({
      organizationId: req.tenantId,
      $or: [{ userId: null }, { userId: req.user._id }],
    })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    return ApiResponse.success(res, items);
  })
);

platformRouter.patch(
  '/notifications/:id/read',
  asyncHandler(async (req: any, res) => {
    if (req.params.id === 'all') {
      await Notification.updateMany({ organizationId: req.tenantId }, { isRead: true });
    } else {
      await Notification.findOneAndUpdate({ _id: req.params.id, organizationId: req.tenantId }, { isRead: true });
    }
    return ApiResponse.success(res, null, 'Marked read');
  })
);

platformRouter.get(
  '/audit-logs',
  requirePermission(PERMISSIONS.AUDIT_VIEW),
  asyncHandler(async (req: any, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const [items, total] = await Promise.all([
      AuditLog.find({ organizationId: req.tenantId }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      AuditLog.countDocuments({ organizationId: req.tenantId }),
    ]);
    return ApiResponse.paginated(res, items, total, page, limit);
  })
);

platformRouter.get(
  '/users',
  requirePermission(PERMISSIONS.SETTINGS_VIEW),
  asyncHandler(async (req: any, res) => {
    const users = await User.find({ organizationId: req.tenantId, deletedAt: null })
      .select('-password')
      .sort({ createdAt: -1 })
      .lean();
    return ApiResponse.success(res, users);
  })
);

platformRouter.post(
  '/users',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const user = await User.create({
      ...req.body,
      email: req.body.email.toLowerCase(),
      organizationId: req.tenantId,
    });
    return ApiResponse.success(res, { id: user._id, name: user.name, email: user.email, role: user.role }, 'User created', 201);
  })
);

platformRouter.get(
  '/roles',
  requirePermission(PERMISSIONS.SETTINGS_VIEW),
  asyncHandler(async (req: any, res) => {
    const roles = await Role.find({ $or: [{ organizationId: null }, { organizationId: req.tenantId }] }).lean();
    return ApiResponse.success(res, {
      roles,
      defaultMatrix: ROLE_PERMISSIONS,
      allPermissions: Object.values(PERMISSIONS),
    });
  })
);

platformRouter.get(
  '/settings/organization',
  requirePermission(PERMISSIONS.SETTINGS_VIEW),
  asyncHandler(async (req: any, res) => {
    const org = await Organization.findById(req.tenantId).lean();
    return ApiResponse.success(res, org);
  })
);

platformRouter.patch(
  '/settings/organization',
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(async (req: any, res) => {
    const org = await Organization.findByIdAndUpdate(req.tenantId, req.body, { new: true });
    return ApiResponse.success(res, org, 'Organization updated');
  })
);

platformRouter.get(
  '/organizations',
  authorizeRoles(ROLES.PLATFORM_SUPER_ADMIN),
  asyncHandler(async (_req, res) => {
    const orgs = await Organization.find({ deletedAt: null }).sort({ createdAt: 1 }).lean();
    return ApiResponse.success(res, orgs);
  })
);
