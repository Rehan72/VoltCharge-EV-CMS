import { Router } from 'express';
import { getAnalytics, getOverview } from '../controllers/dashboardController.js';
import { authenticate } from '../middleware/auth.js';
import { enforceTenant } from '../middleware/tenant.js';
import { requirePermission } from '../middleware/rbac.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(authenticate, enforceTenant);
router.get('/overview', requirePermission(PERMISSIONS.DASHBOARD_VIEW), getOverview);
router.get('/analytics', requirePermission(PERMISSIONS.ANALYTICS_VIEW), getAnalytics);

export default router;
