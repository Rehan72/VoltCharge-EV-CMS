import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { Router } from 'express';
import { env } from '../../config/env.js';
import { Driver, Organization, RefreshToken, Role, User, Wallet } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ROLE_PERMISSIONS, ROLES } from '../../constants/roles.js';
import { authenticate, enforceTenant, validate } from '../../middleware/index.js';
import { recordAudit } from '../../services/auditService.js';
import { loginValidator, registerValidator } from '@voltcharge/shared-validators';

function signAccessToken(user: any) {
  return jwt.sign(
    {
      userId: user._id.toString(),
      organizationId: user.organizationId.toString(),
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn as any }
  );
}

const hashToken = (raw: string) => crypto.createHash('sha256').update(raw).digest('hex');

async function issueRefreshToken(user: any, ipAddress?: string, familyId?: string) {
  const rawToken = crypto.randomBytes(40).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + env.refreshTokenExpiresDays * 24 * 3600 * 1000);
  await RefreshToken.create({
    userId: user._id,
    organizationId: user.organizationId,
    tokenHash,
    familyId: familyId || crypto.randomBytes(12).toString('hex'),
    expiresAt,
    createdByIp: ipAddress,
  });
  return { rawToken, tokenHash };
}

function sanitizeUser(user: any, org: any) {
  const basePerms = ROLE_PERMISSIONS[user.role as keyof typeof ROLE_PERMISSIONS] || [];
  const perms = Array.from(new Set([...basePerms, ...(user.customPermissions || [])]));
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

export const authRouter = Router();

authRouter.post(
  '/login',
  validate(loginValidator),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email.toLowerCase(), deletedAt: null }).select('+password');
    if (!user || !(await (user as any).comparePassword(password))) {
      throw new ApiError(401, 'Invalid email or password');
    }
    if (user.status !== 'Active') {
      throw new ApiError(403, `Account is ${user.status}`);
    }

    const org = await Organization.findById(user.organizationId);
    user.lastLoginAt = new Date();
    user.loginHistory.push({
      at: new Date(),
      ip: req.ip,
      userAgent: req.headers['user-agent'] || 'unknown',
    });
    if (user.loginHistory.length > 20) {
      user.loginHistory = user.loginHistory.slice(-20) as any;
    }
    await user.save();

    const token = signAccessToken(user);
    const { rawToken: refreshToken } = await issueRefreshToken(user, req.ip);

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
  })
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    if (!refreshToken) throw new ApiError(400, 'Refresh token is required');

    const incomingHash = hashToken(refreshToken);
    const stored = await RefreshToken.findOne({ tokenHash: incomingHash });
    if (!stored) throw new ApiError(401, 'Invalid refresh token');

    // Reuse detection: if token already revoked, revoke entire family!
    if (stored.revokedAt) {
      await RefreshToken.updateMany(
        { familyId: stored.familyId, revokedAt: null },
        { revokedAt: new Date() }
      );
      throw new ApiError(401, 'Refresh token reuse detected. Session family revoked.');
    }

    if (stored.expiresAt < new Date()) {
      throw new ApiError(401, 'Refresh token expired');
    }

    const user = await User.findById(stored.userId);
    if (!user || user.status !== 'Active') throw new ApiError(401, 'User unavailable');
    const org = await Organization.findById(user.organizationId);

    const { rawToken: nextRefresh, tokenHash: nextHash } = await issueRefreshToken(
      user,
      req.ip,
      stored.familyId
    );
    stored.revokedAt = new Date();
    stored.replacedByTokenHash = nextHash;
    await stored.save();

    const token = signAccessToken(user);
    return ApiResponse.success(
      res,
      { token, refreshToken: nextRefresh, user: sanitizeUser(user, org) },
      'Token rotated'
    );
  })
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const { refreshToken } = req.body || {};
    if (refreshToken) {
      await RefreshToken.findOneAndUpdate(
        { tokenHash: hashToken(refreshToken) },
        { revokedAt: new Date() }
      );
    }
    return ApiResponse.success(res, null, 'Signed out cleanly');
  })
);

authRouter.post(
  '/register',
  validate(registerValidator),
  asyncHandler(async (req, res) => {
    const { organizationName, name, email, password, phone } = req.body;
    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) throw new ApiError(409, 'Email already registered');

    let org: any = null;
    let assignedRole = ROLES.DRIVER;

    if (organizationName) {
      const slug = organizationName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const code = slug.slice(0, 5).toUpperCase() + Math.floor(100 + Math.random() * 899);
      org = await Organization.create({
        name: organizationName,
        slug: `${slug}-${Date.now().toString(36)}`,
        code,
        contactEmail: email,
        contactPhone: phone,
      });
      assignedRole = ROLES.ORGANIZATION_ADMIN;
    } else {
      org = await Organization.findOne({ status: 'Active' }).sort({ createdAt: 1 });
      if (!org) throw new ApiError(400, 'No active organization available');
    }

    const roleDoc = await Role.findOne({ code: assignedRole });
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

    if (assignedRole === ROLES.DRIVER) {
      const driver = await Driver.create({
        organizationId: org._id,
        userId: user._id,
        driverCode: `DRV-${Date.now().toString(36).toUpperCase()}`,
        name,
        email: user.email,
        phone: phone || '+91-9000000000',
      });
      await Wallet.create({
        organizationId: org._id,
        driverId: driver._id,
        balance: 1000,
        currency: org.defaultCurrency,
      });
      user.driverId = driver._id;
      await user.save();
    }

    const token = signAccessToken(user);
    const { rawToken: refreshToken } = await issueRefreshToken(user, req.ip);
    return ApiResponse.success(res, { token, refreshToken, user: sanitizeUser(user, org) }, 'Registered', 201);
  })
);

authRouter.get(
  '/me',
  authenticate,
  enforceTenant,
  asyncHandler(async (req: any, res) => {
    const user = await User.findById(req.user._id);
    const org = await Organization.findById(req.tenantId);
    return ApiResponse.success(res, { user: sanitizeUser(user, org) });
  })
);

authRouter.patch(
  '/profile',
  authenticate,
  enforceTenant,
  asyncHandler(async (req: any, res) => {
    const user = await User.findById(req.user._id);
    if (!user) throw new ApiError(404, 'User not found');
    const { name, phone, timezone, notificationPreferences } = req.body;
    if (name) user.name = name;
    if (phone !== undefined) user.phone = phone;
    if (timezone) user.timezone = timezone;
    if (notificationPreferences) {
      user.notificationPreferences = { ...(user.notificationPreferences as any), ...notificationPreferences };
    }
    await user.save();
    const org = await Organization.findById(req.tenantId);
    return ApiResponse.success(res, { user: sanitizeUser(user, org) }, 'Profile updated');
  })
);
