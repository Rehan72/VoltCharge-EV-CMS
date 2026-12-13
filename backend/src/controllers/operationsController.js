import crypto from 'crypto';
import {
  AuditLog,
  Charger,
  EnergyMeter,
  MaintenanceTicket,
  Notification,
  Organization,
  RefreshToken,
  Role,
  User,
  WorkOrder,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination } from '../utils/queryHelpers.js';
import { ROLE_PERMISSIONS, PERMISSIONS } from '../constants/roles.js';
import { emitChargerStatus, emitNotification } from '../services/socketService.js';
import { recordAudit } from '../services/auditService.js';

/* ===================== MAINTENANCE & WORK ORDERS ===================== */
export const listTickets = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { organizationId: req.tenantId };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.priority) filter.priority = req.query.priority;

  const [items, total] = await Promise.all([
    MaintenanceTicket.find(filter)
      .populate('locationId', 'name siteId city')
      .populate('chargerId', 'name chargerId status')
      .populate('assignedTo', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    MaintenanceTicket.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, items, total, page, limit);
});

export const createTicket = asyncHandler(async (req, res) => {
  const ticketNumber = `TKT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const ticket = await MaintenanceTicket.create({
    ...req.body,
    organizationId: req.tenantId,
    ticketNumber,
    reportedBy: req.user._id,
    slaTargetAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });

  if (req.body.priority === 'Critical' && req.body.chargerId) {
    const ch = await Charger.findByIdAndUpdate(
      req.body.chargerId,
      { status: 'Faulted' },
      { new: true }
    );
    if (ch) emitChargerStatus(req.tenantId, ch);
  }

  const notif = await Notification.create({
    organizationId: req.tenantId,
    title: `Maintenance Ticket ${ticketNumber}`,
    message: `${ticket.title} (${ticket.priority} priority)`,
    type: 'Maintenance',
    severity: ticket.priority === 'Critical' ? 'error' : 'warning',
    link: '/maintenance',
  });
  emitNotification(req.tenantId, notif);

  return ApiResponse.success(res, ticket, 'Maintenance ticket created', 201);
});

export const updateTicket = asyncHandler(async (req, res) => {
  const ticket = await MaintenanceTicket.findOne({ _id: req.params.id, organizationId: req.tenantId });
  if (!ticket) throw new ApiError(404, 'Maintenance ticket not found');

  Object.assign(ticket, req.body);
  if (['Resolved', 'Closed'].includes(req.body.status) && !ticket.resolvedAt) {
    ticket.resolvedAt = new Date();
  }
  await ticket.save();

  return ApiResponse.success(res, ticket, 'Maintenance ticket updated');
});

export const listWorkOrders = asyncHandler(async (req, res) => {
  const items = await WorkOrder.find({ organizationId: req.tenantId })
    .populate('ticketId', 'ticketNumber title priority')
    .populate('locationId', 'name siteId')
    .populate('chargerId', 'name chargerId')
    .sort({ scheduledDate: -1 })
    .lean();
  return ApiResponse.success(res, items);
});

export const createWorkOrder = asyncHandler(async (req, res) => {
  const workOrder = await WorkOrder.create({
    ...req.body,
    organizationId: req.tenantId,
    workOrderNumber: `WO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
  });
  return ApiResponse.success(res, workOrder, 'Work order scheduled', 201);
});

export const updateWorkOrder = asyncHandler(async (req, res) => {
  const wo = await WorkOrder.findOneAndUpdate(
    { _id: req.params.id, organizationId: req.tenantId },
    req.body,
    { new: true }
  );
  if (!wo) throw new ApiError(404, 'Work order not found');
  return ApiResponse.success(res, wo, 'Work order updated');
});

/* ===================== ENERGY & POWER MANAGEMENT ===================== */
export const getEnergyOverview = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.tenantId };
  if (req.query.locationId) filter.locationId = req.query.locationId;

  const readings = await EnergyMeter.find(filter)
    .populate('locationId', 'name siteId gridCapacityKw solarCapacityKw')
    .populate('chargerId', 'name chargerId loadBalanceGroup')
    .sort({ timestamp: -1 })
    .limit(60)
    .lean();

  const summary = readings.reduce(
    (acc, r) => {
      acc.currentActivePowerKw += r.activePowerKw || 0;
      acc.totalGridImportKw += r.gridImportKw || 0;
      acc.totalSolarKw += r.solarGenerationKw || 0;
      acc.totalEnergyKwh += r.energyDeliveredKwh || 0;
      return acc;
    },
    { currentActivePowerKw: 0, totalGridImportKw: 0, totalSolarKw: 0, totalEnergyKwh: 0 }
  );

  return ApiResponse.success(res, {
    summary: {
      currentActivePowerKw: Math.round(summary.currentActivePowerKw * 10) / 10,
      totalGridImportKw: Math.round(summary.totalGridImportKw * 10) / 10,
      totalSolarKw: Math.round(summary.totalSolarKw * 10) / 10,
      totalEnergyKwh: Math.round(summary.totalEnergyKwh * 10) / 10,
      renewableSharePercent:
        summary.totalGridImportKw + summary.totalSolarKw > 0
          ? Math.round((summary.totalSolarKw / (summary.totalGridImportKw + summary.totalSolarKw)) * 1000) / 10
          : 0,
    },
    readings: readings.reverse(),
  });
});

/* ===================== NOTIFICATIONS & AUDIT LOGS ===================== */
export const listNotifications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const visibleToUser = {
    organizationId: req.tenantId,
    $or: [{ userId: null }, { userId: req.user._id }],
  };
  const filter = { ...visibleToUser };
  if (req.query.isRead !== undefined) {
    if (!['true', 'false'].includes(req.query.isRead)) {
      throw new ApiError(422, 'isRead must be true or false');
    }
    filter.isRead = req.query.isRead === 'true';
  }
  if (req.query.severity !== undefined) {
    if (!['info', 'success', 'warning', 'error'].includes(req.query.severity)) {
      throw new ApiError(422, 'Invalid notification severity');
    }
    filter.severity = req.query.severity;
  }
  if (req.query.type !== undefined) {
    if (!['Session', 'ChargerFault', 'Billing', 'Maintenance', 'Reservation', 'System'].includes(req.query.type)) {
      throw new ApiError(422, 'Invalid notification type');
    }
    filter.type = req.query.type;
  }
  if (req.query.search !== undefined) {
    if (typeof req.query.search !== 'string' || req.query.search.trim().length > 100) {
      throw new ApiError(422, 'Notification search must be 100 characters or fewer');
    }
    const searchFilter = buildSearchFilter(req.query.search, ['title', 'message']);
    if (searchFilter) filter.$and = [searchFilter];
  }
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...visibleToUser, isRead: false }),
  ]);
  return ApiResponse.paginated(res, items, total, page, limit, 'Success', { unreadCount });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const isRead = req.body?.isRead ?? true;
  if (typeof isRead !== 'boolean') {
    throw new ApiError(422, 'isRead must be a boolean');
  }
  const visibleToUser = {
    organizationId: req.tenantId,
    $or: [{ userId: null }, { userId: req.user._id }],
  };
  if (req.params.id === 'all') {
    await Notification.updateMany(visibleToUser, { isRead });
    return ApiResponse.success(res, null, isRead ? 'All notifications marked read' : 'All notifications marked unread');
  }
  const notification = await Notification.findOneAndUpdate(
    { ...visibleToUser, _id: req.params.id },
    { isRead },
    { new: true }
  );
  if (!notification) throw new ApiError(404, 'Notification not found');
  return ApiResponse.success(res, notification, `Notification marked ${isRead ? 'read' : 'unread'}`);
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { organizationId: req.tenantId };
  if (req.query.resourceType) filter.resourceType = req.query.resourceType;

  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, items, total, page, limit);
});

/* ===================== SETTINGS, USERS, ROLES, ORGANIZATIONS ===================== */
export const listUsers = asyncHandler(async (req, res) => {
  const users = await User.find({ organizationId: req.tenantId })
    .select('-password')
    .sort({ createdAt: -1 })
    .lean();
  return ApiResponse.success(res, users);
});

export const createUser = asyncHandler(async (req, res) => {
  const existing = await User.findOne({ email: req.body.email.toLowerCase() });
  if (existing) throw new ApiError(409, 'Email already registered');

  const user = await User.create({
    organizationId: req.tenantId,
    name: req.body.name,
    email: req.body.email.toLowerCase(),
    password: req.body.password,
    role: req.body.role,
    phone: req.body.phone,
    timezone: req.body.timezone,
  });

  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'USER_CREATED',
    resourceType: 'User',
    resourceId: user._id,
    details: { email: user.email, role: user.role },
  });

  return ApiResponse.success(res, { id: user._id, name: user.name, email: user.email, role: user.role }, 'User created', 201);
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, organizationId: req.tenantId });
  if (!user) throw new ApiError(404, 'User not found');
  if (user.role === 'Super Admin' && req.user.role !== 'Super Admin') {
    throw new ApiError(403, 'Only a Super Admin can modify a Super Admin account');
  }
  if (user._id.toString() === req.user._id.toString() && req.body.role && req.body.role !== user.role) {
    throw new ApiError(400, 'You cannot change your own role');
  }
  if (req.body.email) {
    const duplicate = await User.findOne({
      email: req.body.email.toLowerCase(),
      _id: { $ne: user._id },
    });
    if (duplicate) throw new ApiError(409, 'Email already registered');
    user.email = req.body.email.toLowerCase();
  }

  for (const field of ['name', 'role', 'phone', 'timezone']) {
    if (req.body[field] !== undefined) user[field] = req.body[field];
  }
  await user.save();

  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'USER_UPDATED',
    resourceType: 'User',
    resourceId: user._id,
    details: { email: user.email, role: user.role },
  });

  return ApiResponse.success(res, { id: user._id, name: user.name, email: user.email, role: user.role, status: user.status }, 'User updated');
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, organizationId: req.tenantId }).select('+tokenVersion');
  if (!user) throw new ApiError(404, 'User not found');
  if (user._id.toString() === req.user._id.toString() && req.body.status !== 'Active') {
    throw new ApiError(400, 'You cannot suspend your own account');
  }
  if (user.role === 'Super Admin' && req.user.role !== 'Super Admin') {
    throw new ApiError(403, 'Only a Super Admin can suspend a Super Admin account');
  }

  user.status = req.body.status;
  if (user.status === 'Suspended') user.tokenVersion += 1;
  await user.save();
  if (user.status === 'Suspended') {
    await RefreshToken.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }

  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: user.status === 'Suspended' ? 'USER_SUSPENDED' : 'USER_ACTIVATED',
    resourceType: 'User',
    resourceId: user._id,
    details: { status: user.status },
  });

  return ApiResponse.success(
    res,
    { id: user._id, name: user.name, email: user.email, role: user.role, status: user.status },
    `User ${user.status === 'Suspended' ? 'suspended' : 'activated'}`
  );
});

export const listRolesAndPermissions = asyncHandler(async (req, res) => {
  const roles = await Role.find({
    $or: [{ organizationId: null }, { organizationId: req.tenantId }],
  }).lean();

  return ApiResponse.success(res, {
    roles,
    defaultMatrix: ROLE_PERMISSIONS,
    allPermissions: Object.values(PERMISSIONS),
  });
});

export const getOrganizationSettings = asyncHandler(async (req, res) => {
  const org = await Organization.findById(req.tenantId).lean();
  if (!org) throw new ApiError(404, 'Organization not found');
  return ApiResponse.success(res, org);
});

export const updateOrganizationSettings = asyncHandler(async (req, res) => {
  const org = await Organization.findById(req.tenantId);
  if (!org) throw new ApiError(404, 'Organization not found');

  for (const field of [
    'name',
    'contactEmail',
    'contactPhone',
    'address',
    'taxId',
    'defaultCurrency',
    'defaultTimezone',
  ]) {
    if (req.body[field] !== undefined) org[field] = req.body[field];
  }
  for (const field of ['billingConfig', 'ocppConfig']) {
    if (req.body[field]) {
      org[field] = { ...(org[field]?.toObject?.() || {}), ...req.body[field] };
    }
  }
  await org.save();
  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'ORGANIZATION_SETTINGS_UPDATED',
    resourceType: 'Organization',
    resourceId: org._id,
  });
  return ApiResponse.success(res, org, 'Organization settings updated');
});

export const listOrganizations = asyncHandler(async (req, res) => {
  const orgs = await Organization.find().sort({ createdAt: 1 }).lean();
  return ApiResponse.success(res, orgs);
});
