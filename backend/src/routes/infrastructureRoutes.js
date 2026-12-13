import { Router } from 'express';
import {
  createCharger,
  createConnector,
  createEvse,
  createLocation,
  deleteCharger,
  deleteLocation,
  getCharger,
  getLocation,
  listChargers,
  listConnectors,
  listEvses,
  listLocations,
  listMapLocations,
  remoteChargerAction,
  updateCharger,
  updateConnectorStatus,
  updateLocation,
} from '../controllers/infrastructureController.js';
import { authenticate } from '../middleware/auth.js';
import { enforceTenant } from '../middleware/tenant.js';
import { requirePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';
import { PERMISSIONS } from '../constants/roles.js';
import {
  chargerSchema,
  chargerUpdateSchema,
  connectorSchema,
  connectorStatusSchema,
  evseSchema,
  infrastructureIdParamsSchema,
  locationSchema,
  locationUpdateSchema,
  remoteChargerActionSchema,
} from '../validators/infrastructureValidators.js';

const router = Router();
router.use(authenticate, enforceTenant);

// Locations
router.get('/locations', requirePermission(PERMISSIONS.LOCATIONS_VIEW), listLocations);
router.get('/locations/map-data', requirePermission(PERMISSIONS.LOCATIONS_VIEW), listMapLocations);
router.get(
  '/locations/:id',
  requirePermission(PERMISSIONS.LOCATIONS_VIEW),
  validate(infrastructureIdParamsSchema, 'params'),
  getLocation
);
router.post('/locations', requirePermission(PERMISSIONS.LOCATIONS_MANAGE), validate(locationSchema), createLocation);
router.patch(
  '/locations/:id',
  requirePermission(PERMISSIONS.LOCATIONS_MANAGE),
  validate(infrastructureIdParamsSchema, 'params'),
  validate(locationUpdateSchema),
  updateLocation
);
router.delete(
  '/locations/:id',
  requirePermission(PERMISSIONS.LOCATIONS_MANAGE),
  validate(infrastructureIdParamsSchema, 'params'),
  deleteLocation
);

// Chargers (also aliased at /stations)
router.get('/chargers', requirePermission(PERMISSIONS.CHARGERS_VIEW), listChargers);
router.get(
  '/chargers/:id',
  requirePermission(PERMISSIONS.CHARGERS_VIEW),
  validate(infrastructureIdParamsSchema, 'params'),
  getCharger
);
router.post('/chargers', requirePermission(PERMISSIONS.CHARGERS_MANAGE), validate(chargerSchema), createCharger);
router.patch(
  '/chargers/:id',
  requirePermission(PERMISSIONS.CHARGERS_MANAGE),
  validate(infrastructureIdParamsSchema, 'params'),
  validate(chargerUpdateSchema),
  updateCharger
);
router.delete(
  '/chargers/:id',
  requirePermission(PERMISSIONS.CHARGERS_MANAGE),
  validate(infrastructureIdParamsSchema, 'params'),
  deleteCharger
);
router.post(
  '/chargers/:id/remote',
  requirePermission(PERMISSIONS.CHARGERS_CONTROL),
  validate(infrastructureIdParamsSchema, 'params'),
  validate(remoteChargerActionSchema),
  remoteChargerAction
);

// EVSEs & Connectors
router.get('/evses', requirePermission(PERMISSIONS.CHARGERS_VIEW), listEvses);
router.post('/evses', requirePermission(PERMISSIONS.CHARGERS_MANAGE), validate(evseSchema), createEvse);
router.get('/connectors', requirePermission(PERMISSIONS.CHARGERS_VIEW), listConnectors);
router.post('/connectors', requirePermission(PERMISSIONS.CHARGERS_MANAGE), validate(connectorSchema), createConnector);
router.patch(
  '/connectors/:id/status',
  requirePermission(PERMISSIONS.CHARGERS_CONTROL),
  validate(infrastructureIdParamsSchema, 'params'),
  validate(connectorStatusSchema),
  updateConnectorStatus
);

export default router;
