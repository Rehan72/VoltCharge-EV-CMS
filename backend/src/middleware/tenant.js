import mongoose from 'mongoose';
import { ROLES } from '../constants/roles.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Enforces multi-tenant isolation.
 * Only Super Admin can optionally inspect another organization via x-organization-id header.
 * All other roles are strictly scoped to their authenticated organizationId.
 */
export function enforceTenant(req, res, next) {
  if (!req.user) {
    return next(new ApiError(401, 'Authentication required.'));
  }

  const requestedOrgId = req.headers['x-organization-id'];
  if (requestedOrgId && req.user.role === ROLES.SUPER_ADMIN) {
    if (!mongoose.Types.ObjectId.isValid(requestedOrgId)) {
      return next(new ApiError(400, 'Invalid organization header ID.'));
    }
    req.tenantId = new mongoose.Types.ObjectId(requestedOrgId);
  } else {
    req.tenantId = req.user.organizationId;
  }

  // Scope helpers for Fleet Manager, Site Manager, and Driver
  req.tenantFilter = { organizationId: req.tenantId };

  if (req.user.role === ROLES.SITE_MANAGER) {
    req.locationScopeIds = req.user.assignedLocationIds || [];
  }
  if (req.user.role === ROLES.FLEET_MANAGER && req.user.fleetId) {
    req.fleetScopeId = req.user.fleetId;
  }
  if (req.user.role === ROLES.DRIVER && req.user.driverId) {
    req.driverScopeId = req.user.driverId;
  }

  next();
}
