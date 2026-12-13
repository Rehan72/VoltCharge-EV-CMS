import { Router } from 'express';
import authRoutes from './authRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import infrastructureRoutes from './infrastructureRoutes.js';
import sessionAndTariffRoutes from './sessionAndTariffRoutes.js';
import operationsRoutes from './operationsRoutes.js';

const router = Router();

router.get('/health', (req, res) => {
  res.json({
    success: true,
    service: 'VoltCharge EV CMS API',
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/', infrastructureRoutes);
router.use('/', sessionAndTariffRoutes);
router.use('/', operationsRoutes);

export default router;
