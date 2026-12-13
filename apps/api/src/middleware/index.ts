import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Organization, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLE_PERMISSIONS, ROLES } from '../constants/roles.js';
import mongoose from 'mongoose';

export const authenticate = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication required. Missing bearer token.');
  }

  const token = authHeader.split(' ')[1];
  let decoded: any;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new ApiError(401, 'Invalid or expired access token.');
  }

  const user = await User.findById(decoded.userId).populate('roleRef');
  if (!user || user.status !== 'Active') {
    throw new ApiError(401, 'User account not found or inactive.');
  }

  const org = await Organization.findById(user.organizationId);
  if (!org || org.status === 'Suspended') {
    throw new ApiError(403, 'Organization is suspended or unavailable.');
  }

  const basePerms = ROLE_PERMISSIONS[user.role as keyof typeof ROLE_PERMISSIONS] || [];
  const refPerms = (user.roleRef as any)?.permissions || [];
  const permissions = Array.from(new Set([...basePerms, ...refPerms, ...(user.customPermissions || [])]));

  (req as any).user = {
    id: user._id.toString(),
    _id: user._id,
    organizationId: user.organizationId,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions,
    assignedLocationIds: user.assignedLocationIds || [],
    fleetId: user.fleetId || null,
    driverId: user.driverId || null,
    timezone: user.timezone || org.defaultTimezone || 'Asia/Kolkata',
  };
  (req as any).organization = org;
  next();
});

export function authorizeRoles(...allowedRoles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = (req as any).user;
    if (!user) return next(new ApiError(401, 'Authentication required.'));
    if (user.role === ROLES.PLATFORM_SUPER_ADMIN || allowedRoles.includes(user.role)) {
      return next();
    }
    return next(new ApiError(403, `Role '${user.role}' is not authorized.`));
  };
}

export function requirePermission(...required: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = (req as any).user;
    if (!user) return next(new ApiError(401, 'Authentication required.'));
    if (user.role === ROLES.PLATFORM_SUPER_ADMIN) return next();
    const hasAll = required.every((p) => (user.permissions || []).includes(p));
    if (!hasAll) {
      return next(new ApiError(403, `Missing required permission(s): ${required.join(', ')}`));
    }
    return next();
  };
}

export function enforceTenant(req: Request, _res: Response, next: NextFunction) {
  const user = (req as any).user;
  if (!user) return next(new ApiError(401, 'Authentication required.'));

  const requestedOrgId = req.headers['x-organization-id'] as string | undefined;
  if (requestedOrgId && user.role === ROLES.PLATFORM_SUPER_ADMIN) {
    if (!mongoose.Types.ObjectId.isValid(requestedOrgId)) {
      return next(new ApiError(400, 'Invalid organization header ID.'));
    }
    (req as any).tenantId = new mongoose.Types.ObjectId(requestedOrgId);
  } else {
    // Never trust client-supplied tenant ID for non-Super-Admin roles
    (req as any).tenantId = user.organizationId;
  }

  if (user.role === ROLES.SITE_MANAGER && user.assignedLocationIds?.length > 0) {
    (req as any).locationScopeIds = user.assignedLocationIds;
  }
  if (user.role === ROLES.FLEET_MANAGER && user.fleetId) {
    (req as any).fleetScopeId = user.fleetId;
  }
  if (user.role === ROLES.DRIVER && user.driverId) {
    (req as any).driverScopeId = user.driverId;
  }

  next();
}

export function verifyGatewaySecret(req: Request, _res: Response, next: NextFunction) {
  const secret = req.headers['x-gateway-secret'];
  if (!secret || secret !== env.gatewaySharedSecret) {
    return next(new ApiError(401, 'Invalid OCPP gateway shared secret.'));
  }
  next();
}

export function validate(schema: any, source: 'body' | 'query' | 'params' = 'body') {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue: any) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(new ApiError(422, 'Validation failed', details));
    }
    req[source] = result.data;
    next();
  };
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let details = err.details || null;

  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Database validation failed';
    details = Object.values(err.errors).map((e: any) => ({ path: e.path, message: e.message }));
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid identifier format for ${err.path}`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const keys = Object.keys(err.keyPattern || {});
    message = keys.includes('connectorId')
      ? 'Connector already has an active or preparing charging session.'
      : `Duplicate value for unique field(s): ${keys.join(', ')}`;
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(details ? { details } : {}),
    ...(env.nodeEnv === 'development' && statusCode >= 500 ? { stack: err.stack } : {}),
  });
}
