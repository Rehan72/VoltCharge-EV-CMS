import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User, Organization } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLE_PERMISSIONS } from '../constants/roles.js';

export const authenticate = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication required. Missing bearer token.');
  }

  const token = authHeader.split(' ')[1];
  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new ApiError(401, 'Invalid or expired authentication token.');
  }

  const user = await User.findById(decoded.userId).select('+tokenVersion').populate('roleRef');
  if (!user || user.status !== 'Active') {
    throw new ApiError(401, 'User account not found or inactive.');
  }
  if ((decoded.tokenVersion ?? 0) !== user.tokenVersion) {
    throw new ApiError(401, 'Authentication token has been revoked.');
  }

  const org = await Organization.findById(user.organizationId);
  if (!org || org.status === 'Suspended') {
    throw new ApiError(403, 'Organization is suspended or unavailable.');
  }

  const basePermissions = ROLE_PERMISSIONS[user.role] || [];
  const rolePermissions = user.roleRef?.permissions || [];
  const effectivePermissions = Array.from(
    new Set([...basePermissions, ...rolePermissions, ...(user.customPermissions || [])])
  );

  req.user = {
    id: user._id.toString(),
    _id: user._id,
    organizationId: user.organizationId,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: effectivePermissions,
    assignedLocationIds: user.assignedLocationIds || [],
    fleetId: user.fleetId || null,
    driverId: user.driverId || null,
    timezone: user.timezone || org.defaultTimezone || 'Asia/Kolkata',
  };
  req.organization = org;
  next();
});
