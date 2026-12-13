import { Router } from 'express';
import {
  activateTariff,
  createTariff,
  createTariffRule,
  deactivateTariff,
  deleteTariff,
  deleteTariffRule,
  duplicateTariff,
  getTariff,
  getTariffDashboard,
  getTariffHistory,
  listTariffs,
  previewTariffCost,
  updateTariff,
  updateTariffRule,
} from '../controllers/tariffController.js';
import {
  calculatePricingEstimate,
  createPromotion,
  createTariffAssignment,
  createTaxConfiguration,
  deletePromotion,
  deleteTariffAssignment,
  deleteTaxConfiguration,
  getPromotion,
  getTaxConfiguration,
  getTariffAssignment,
  listPromotions,
  listTariffAssignments,
  listTaxConfigurations,
  previewAssignment,
  updatePromotion,
  updateTariffAssignment,
  updateTaxConfiguration,
} from '../controllers/pricingController.js';
import {
  bookReservation,
  cancelReservation,
  getSession,
  listReservations,
  listSessions,
  startSession,
  stopSession,
  updateTelemetry,
} from '../controllers/sessionController.js';
import { authenticate } from '../middleware/auth.js';
import { enforceTenant } from '../middleware/tenant.js';
import { requirePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';
import { PERMISSIONS } from '../constants/roles.js';
import {
  reservationSchema,
  assignmentPreviewSchema,
  startSessionSchema,
  stopSessionSchema,
  pricingCalculateSchema,
  promotionSchema,
  promotionUpdateSchema,
  tariffAssignmentSchema,
  tariffAssignmentUpdateSchema,
  tariffRuleSchema,
  tariffSchema,
  tariffUpdateSchema,
  tariffRuleUpdateSchema,
  taxConfigurationSchema,
  taxConfigurationUpdateSchema,
} from '../validators/sessionAndTariffValidators.js';

const router = Router();
router.use(authenticate, enforceTenant);

// Tariffs
router.get('/tariffs/overview', requirePermission(PERMISSIONS.TARIFFS_VIEW), getTariffDashboard);
router.get('/tariffs', requirePermission(PERMISSIONS.TARIFFS_VIEW), listTariffs);
router.post('/tariffs', requirePermission(PERMISSIONS.TARIFFS_MANAGE), validate(tariffSchema), createTariff);
router.get('/tariffs/:id/history', requirePermission(PERMISSIONS.TARIFFS_VIEW), getTariffHistory);
router.get('/tariffs/:id/assignments', requirePermission(PERMISSIONS.TARIFFS_VIEW), listTariffAssignments);
router.post('/tariffs/:id/assignments', requirePermission(PERMISSIONS.TARIFFS_MANAGE), validate(tariffAssignmentSchema), createTariffAssignment);
router.post('/tariffs/:id/activate', requirePermission(PERMISSIONS.TARIFFS_MANAGE), activateTariff);
router.post('/tariffs/:id/deactivate', requirePermission(PERMISSIONS.TARIFFS_MANAGE), deactivateTariff);
router.post('/tariffs/:id/duplicate', requirePermission(PERMISSIONS.TARIFFS_MANAGE), duplicateTariff);
router.get('/tariffs/:id', requirePermission(PERMISSIONS.TARIFFS_VIEW), getTariff);
router.patch('/tariffs/:id', requirePermission(PERMISSIONS.TARIFFS_MANAGE), validate(tariffUpdateSchema), updateTariff);
router.delete('/tariffs/:id', requirePermission(PERMISSIONS.TARIFFS_MANAGE), deleteTariff);
router.post('/tariffs/rules', requirePermission(PERMISSIONS.TARIFFS_MANAGE), validate(tariffRuleSchema), createTariffRule);
router.patch('/tariffs/rules/:ruleId', requirePermission(PERMISSIONS.TARIFFS_MANAGE), validate(tariffRuleUpdateSchema), updateTariffRule);
router.delete('/tariffs/rules/:ruleId', requirePermission(PERMISSIONS.TARIFFS_MANAGE), deleteTariffRule);
router.post('/tariffs/preview', requirePermission(PERMISSIONS.TARIFFS_VIEW), validate(pricingCalculateSchema), previewTariffCost);
router.post('/pricing/calculate', requirePermission(PERMISSIONS.TARIFFS_VIEW), validate(pricingCalculateSchema), calculatePricingEstimate);

// Tariff assignments, promotions, and tax configurations
router.get('/tariff-assignments', requirePermission(PERMISSIONS.TARIFFS_VIEW), listTariffAssignments);
router.post('/tariff-assignments', requirePermission(PERMISSIONS.TARIFFS_MANAGE), validate(tariffAssignmentSchema), createTariffAssignment);
router.post('/tariff-assignments/preview', requirePermission(PERMISSIONS.TARIFFS_VIEW), validate(assignmentPreviewSchema), previewAssignment);
router.get('/tariff-assignments/:id', requirePermission(PERMISSIONS.TARIFFS_VIEW), getTariffAssignment);
router.patch('/tariff-assignments/:id', requirePermission(PERMISSIONS.TARIFFS_MANAGE), validate(tariffAssignmentUpdateSchema), updateTariffAssignment);
router.delete('/tariff-assignments/:id', requirePermission(PERMISSIONS.TARIFFS_MANAGE), deleteTariffAssignment);
router.get('/promotions', requirePermission(PERMISSIONS.TARIFFS_VIEW), listPromotions);
router.post('/promotions', requirePermission(PERMISSIONS.TARIFFS_MANAGE), validate(promotionSchema), createPromotion);
router.get('/promotions/:id', requirePermission(PERMISSIONS.TARIFFS_VIEW), getPromotion);
router.patch('/promotions/:id', requirePermission(PERMISSIONS.TARIFFS_MANAGE), validate(promotionUpdateSchema), updatePromotion);
router.delete('/promotions/:id', requirePermission(PERMISSIONS.TARIFFS_MANAGE), deletePromotion);
router.get('/tax-configurations', requirePermission(PERMISSIONS.TARIFFS_VIEW), listTaxConfigurations);
router.post('/tax-configurations', requirePermission(PERMISSIONS.TARIFFS_MANAGE), validate(taxConfigurationSchema), createTaxConfiguration);
router.get('/tax-configurations/:id', requirePermission(PERMISSIONS.TARIFFS_VIEW), getTaxConfiguration);
router.patch('/tax-configurations/:id', requirePermission(PERMISSIONS.TARIFFS_MANAGE), validate(taxConfigurationUpdateSchema), updateTaxConfiguration);
router.delete('/tax-configurations/:id', requirePermission(PERMISSIONS.TARIFFS_MANAGE), deleteTaxConfiguration);

// Charging Sessions
router.get('/sessions', requirePermission(PERMISSIONS.SESSIONS_VIEW), listSessions);
router.get('/sessions/:id', requirePermission(PERMISSIONS.SESSIONS_VIEW), getSession);
router.post('/sessions/start', requirePermission(PERMISSIONS.SESSIONS_MANAGE), validate(startSessionSchema), startSession);
router.patch('/sessions/:id/telemetry', requirePermission(PERMISSIONS.SESSIONS_MANAGE), updateTelemetry);
router.post('/sessions/:id/stop', requirePermission(PERMISSIONS.SESSIONS_MANAGE), validate(stopSessionSchema), stopSession);

// Reservations
router.get('/reservations', requirePermission(PERMISSIONS.RESERVATIONS_VIEW), listReservations);
router.post('/reservations', requirePermission(PERMISSIONS.RESERVATIONS_MANAGE), validate(reservationSchema), bookReservation);
router.post('/reservations/:id/cancel', requirePermission(PERMISSIONS.RESERVATIONS_MANAGE), cancelReservation);

export default router;
