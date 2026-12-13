import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Organization, Role, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLE_PERMISSIONS, ROLES } from '../constants/roles.js';
import { recordAudit } from '../services/auditService.js';
import {
  issueRefreshToken,
  revokeRefreshToken,
  rotateRefreshToken,
} from '../services/refreshTokenService.js';

function signToken(user) {
  return jwt.sign(
    {
      userId: user._id.toString(),
      organizationId: user.organizationId.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion || 0,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function sanitizeUser(user, org) {
  const perms = Array.from(
    new Set([...(ROLE_PERMISSIONS[user.role] || []), ...(user.customPermissions || [])])
  );
  return {
    id: user._id,
    organizationId: user.organizationId,
    organization: org
      ? {
          id: org._id,
          name: org.name,
          code: org.code,
          defaultCurrency: org.defaultCurrency,
          defaultTimezone: org.defaultTimezone,
          billingConfig: org.billingConfig,
          ocppConfig: org.ocppConfig,
        }
      : undefined,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: perms,
    phone: user.phone,
    timezone: user.timezone || org?.defaultTimezone || 'Asia/Kolkata',
    assignedLocationIds: user.assignedLocationIds || [],
    fleetId: user.fleetId || null,
    driverId: user.driverId || null,
    notificationPreferences: user.notificationPreferences,
    status: user.status,
    lastLoginAt: user.lastLoginAt,
  };
}

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() }).select('+password +tokenVersion');
  if (!user || !(await user.comparePassword(password))) {
    throw new ApiError(401, 'Invalid email or password');
  }
  if (user.status !== 'Active') {
    throw new ApiError(403, `Account is ${user.status}. Please contact administrator.`);
  }

  const org = await Organization.findById(user.organizationId);
  if (!org || org.status === 'Suspended') {
    throw new ApiError(403, 'Organization is suspended or unavailable.');
  }
  user.lastLoginAt = new Date();
  await user.save();

  const token = signToken(user);
  const { token: refreshToken } = await issueRefreshToken(user);
  await recordAudit({
    organizationId: user.organizationId,
    user,
    action: 'USER_LOGIN',
    resourceType: 'User',
    resourceId: user._id,
    ipAddress: req.ip,
  });

  return ApiResponse.success(
    res,
    { token, refreshToken, user: sanitizeUser(user, org) },
    'Authenticated successfully'
  );
});

export const register = asyncHandler(async (req, res) => {
  const { organizationName, name, email, password, phone } = req.body;

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const slug = organizationName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const code = `${slug.replace(/-/g, '').slice(0, 6).toUpperCase()}${Math.floor(100 + Math.random() * 899)}`;
  const org = await Organization.create({
    name: organizationName,
    slug: `${slug}-${Date.now().toString(36)}`,
    code,
    contactEmail: email,
    contactPhone: phone,
  });
  const assignedRole = ROLES.ADMIN;
  const roleDoc = await Role.findOne({ code: assignedRole, organizationId: null });
  const user = await User.create({
    organizationId: org._id,
    name,
    email: email.toLowerCase(),
    password,
    phone,
    role: assignedRole,
    roleRef: roleDoc?._id,
    timezone: org.defaultTimezone,
  });

  const token = signToken(user);
  const { token: refreshToken } = await issueRefreshToken(user);
  await recordAudit({
    organizationId: org._id,
    user,
    action: 'ORGANIZATION_REGISTERED',
    resourceType: 'Organization',
    resourceId: org._id,
    ipAddress: req.ip,
  });
  return ApiResponse.success(
    res,
    { token, refreshToken, user: sanitizeUser(user, org) },
    'Registration successful',
    201
  );
});

export const refresh = asyncHandler(async (req, res) => {
  const { token: refreshToken, user, organization } = await rotateRefreshToken(req.body.refreshToken);
  const token = signToken(user);
  return ApiResponse.success(
    res,
    { token, refreshToken, user: sanitizeUser(user, organization) },
    'Token refreshed'
  );
});

export const logout = asyncHandler(async (req, res) => {
  const token = await revokeRefreshToken(req.body.refreshToken);
  if (token) {
    const user = await User.findById(token.userId);
    await recordAudit({
      organizationId: token.organizationId,
      user,
      action: 'USER_LOGOUT',
      resourceType: 'User',
      resourceId: token.userId,
      ipAddress: req.ip,
    });
  }
  return ApiResponse.success(res, null, 'Logged out successfully');
});

export const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  const org = await Organization.findById(req.tenantId);
  return ApiResponse.success(res, { user: sanitizeUser(user, org) });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) throw new ApiError(404, 'User not found');

  const { name, phone, timezone, notificationPreferences } = req.body;
  if (name) user.name = name;
  if (phone !== undefined) user.phone = phone;
  if (timezone) user.timezone = timezone;
  if (notificationPreferences) {
    user.notificationPreferences = {
      ...user.notificationPreferences?.toObject?.(),
      ...notificationPreferences,
    };
  }
  await user.save();

  const org = await Organization.findById(req.tenantId);
  return ApiResponse.success(res, { user: sanitizeUser(user, org) }, 'Profile updated');
});
