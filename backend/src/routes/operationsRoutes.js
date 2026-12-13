import { Router } from 'express';
import {
  createDriver,
  createFleet,
  createRfidCard,
  createVehicle,
  deleteDriver,
  listDrivers,
  listFleets,
  listRfidCards,
  listVehicles,
  updateDriver,
  updateFleet,
  updateRfidCard,
} from '../controllers/fleetController.js';
import {
  getInvoice,
  listInvoices,
  listPayments,
  listTransactions,
  listWallets,
  createWalletTopUp,
  getWalletTopUpPaymentStatus,
  refundPayment,
  verifyWalletTopUpPayment,
  walletTopUp,
} from '../controllers/billingController.js';
import {
  createTicket,
  createUser,
  createWorkOrder,
  getEnergyOverview,
  getOrganizationSettings,
  listAuditLogs,
  listNotifications,
  listOrganizations,
  listRolesAndPermissions,
  listTickets,
  listUsers,
  listWorkOrders,
  markNotificationRead,
  updateOrganizationSettings,
  updateTicket,
  updateUser,
  updateUserStatus,
  updateWorkOrder,
} from '../controllers/operationsController.js';
import { authenticate } from '../middleware/auth.js';
import { enforceTenant } from '../middleware/tenant.js';
import { authorizeRoles, requirePermission } from '../middleware/rbac.js';
import { PERMISSIONS, ROLES } from '../constants/roles.js';
import {
  createUserSchema,
  organizationUpdateSchema,
  updateUserSchema,
  updateUserStatusSchema,
} from '../validators/identityValidators.js';
import { validate } from '../middleware/validate.js';
import { globalSearch } from '../controllers/globalSearchController.js';
import {
  walletTopUpOrderSchema,
  walletTopUpVerificationSchema,
} from '../validators/billingValidators.js';

const router = Router();
router.use(authenticate, enforceTenant);

router.get('/search', globalSearch);

// Drivers, Fleets, Vehicles, RFID
router.get('/drivers', requirePermission(PERMISSIONS.DRIVERS_VIEW), listDrivers);
router.post('/drivers', requirePermission(PERMISSIONS.DRIVERS_MANAGE), createDriver);
router.patch('/drivers/:id', requirePermission(PERMISSIONS.DRIVERS_MANAGE), updateDriver);
router.delete('/drivers/:id', requirePermission(PERMISSIONS.DRIVERS_MANAGE), deleteDriver);

router.get('/fleets', requirePermission(PERMISSIONS.FLEETS_VIEW), listFleets);
router.post('/fleets', requirePermission(PERMISSIONS.FLEETS_MANAGE), createFleet);
router.patch('/fleets/:id', requirePermission(PERMISSIONS.FLEETS_MANAGE), updateFleet);

router.get('/vehicles', requirePermission(PERMISSIONS.DRIVERS_VIEW), listVehicles);
router.post('/vehicles', requirePermission(PERMISSIONS.DRIVERS_MANAGE), createVehicle);

router.get('/rfid-cards', requirePermission(PERMISSIONS.DRIVERS_VIEW), listRfidCards);
router.post('/rfid-cards', requirePermission(PERMISSIONS.DRIVERS_MANAGE), createRfidCard);
router.patch('/rfid-cards/:id', requirePermission(PERMISSIONS.DRIVERS_MANAGE), updateRfidCard);

// Billing, Transactions, Refunds, Invoices, Wallets
router.get('/transactions', requirePermission(PERMISSIONS.TRANSACTIONS_VIEW), listTransactions);
router.get('/payments', requirePermission(PERMISSIONS.TRANSACTIONS_VIEW), listPayments);
router.post('/payments/:id/refund', requirePermission(PERMISSIONS.REFUNDS_MANAGE), refundPayment);
router.get('/invoices', requirePermission(PERMISSIONS.INVOICES_VIEW), listInvoices);
router.get('/invoices/:id', requirePermission(PERMISSIONS.INVOICES_VIEW), getInvoice);
router.get('/wallets', requirePermission(PERMISSIONS.TRANSACTIONS_VIEW), listWallets);
router.post(
  '/wallets/:id/top-up/orders',
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  validate(walletTopUpOrderSchema),
  createWalletTopUp
);
router.post(
  '/wallets/:id/top-up/verify',
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  validate(walletTopUpVerificationSchema),
  verifyWalletTopUpPayment
);
router.get(
  '/wallets/:id/top-up/:paymentId',
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  getWalletTopUpPaymentStatus
);
router.post('/wallets/:id/top-up', requirePermission(PERMISSIONS.TRANSACTIONS_VIEW), walletTopUp);

// Maintenance & Energy
router.get('/maintenance/tickets', requirePermission(PERMISSIONS.MAINTENANCE_VIEW), listTickets);
router.post('/maintenance/tickets', requirePermission(PERMISSIONS.MAINTENANCE_MANAGE), createTicket);
router.patch('/maintenance/tickets/:id', requirePermission(PERMISSIONS.MAINTENANCE_MANAGE), updateTicket);
router.get('/maintenance/work-orders', requirePermission(PERMISSIONS.MAINTENANCE_VIEW), listWorkOrders);
router.post('/maintenance/work-orders', requirePermission(PERMISSIONS.MAINTENANCE_MANAGE), createWorkOrder);
router.patch('/maintenance/work-orders/:id', requirePermission(PERMISSIONS.MAINTENANCE_MANAGE), updateWorkOrder);
router.get('/energy', requirePermission(PERMISSIONS.ENERGY_VIEW), getEnergyOverview);

// Notifications & Audit
router.get('/notifications', listNotifications);
router.patch('/notifications/:id/read', markNotificationRead);
router.get('/audit-logs', requirePermission(PERMISSIONS.AUDIT_VIEW), listAuditLogs);

// Settings, Team, Roles, Organizations
router.get('/users', requirePermission(PERMISSIONS.SETTINGS_VIEW), listUsers);
router.post('/users', requirePermission(PERMISSIONS.USERS_MANAGE), validate(createUserSchema), createUser);
router.patch('/users/:id', requirePermission(PERMISSIONS.USERS_MANAGE), validate(updateUserSchema), updateUser);
router.patch(
  '/users/:id/status',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  validate(updateUserStatusSchema),
  updateUserStatus
);
router.get('/roles', requirePermission(PERMISSIONS.SETTINGS_VIEW), listRolesAndPermissions);
router.get('/settings/organization', requirePermission(PERMISSIONS.SETTINGS_VIEW), getOrganizationSettings);
router.get('/organizations/me', requirePermission(PERMISSIONS.SETTINGS_VIEW), getOrganizationSettings);
router.patch(
  ['/settings/organization', '/organizations/me'],
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  validate(organizationUpdateSchema),
  updateOrganizationSettings
);
router.get('/organizations', authorizeRoles(ROLES.SUPER_ADMIN), listOrganizations);

export default router;
