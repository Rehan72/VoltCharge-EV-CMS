import crypto from 'node:crypto';
import { Organization, RefreshToken, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createRawToken() {
  return crypto.randomBytes(48).toString('base64url');
}

async function revokeFamily(token) {
  await RefreshToken.updateMany(
    { familyId: token.familyId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  await User.updateOne({ _id: token.userId }, { $inc: { tokenVersion: 1 } });
}

export async function issueRefreshToken(user, familyId = crypto.randomUUID()) {
  const token = createRawToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
  await RefreshToken.create({
    tokenHash,
    familyId,
    userId: user._id,
    organizationId: user.organizationId,
    expiresAt,
  });
  return { token, expiresAt };
}

export async function rotateRefreshToken(rawToken) {
  const tokenHash = hashToken(rawToken);
  const current = await RefreshToken.findOne({ tokenHash });
  if (!current) throw new ApiError(401, 'Invalid or expired refresh token');

  if (current.consumedAt) {
    await revokeFamily(current);
    throw new ApiError(401, 'Refresh token reuse detected; sign in again');
  }
  if (current.revokedAt || current.expiresAt <= new Date()) {
    throw new ApiError(401, 'Invalid or expired refresh token');
  }

  const [user, organization] = await Promise.all([
    User.findById(current.userId).select('+tokenVersion'),
    Organization.findById(current.organizationId),
  ]);
  if (!user || user.status !== 'Active' || !organization || organization.status === 'Suspended') {
    await RefreshToken.updateMany(
      { familyId: current.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new ApiError(401, 'Account is inactive or unavailable');
  }

  const replacement = await issueRefreshToken(user, current.familyId);
  const consumed = await RefreshToken.findOneAndUpdate(
    { _id: current._id, consumedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { consumedAt: new Date(), replacedByHash: hashToken(replacement.token) } },
    { new: true }
  );
  if (!consumed) {
    await RefreshToken.deleteOne({ tokenHash: hashToken(replacement.token) });
    await revokeFamily(current);
    throw new ApiError(401, 'Refresh token reuse detected; sign in again');
  }

  return { token: replacement.token, user, organization };
}

export async function revokeRefreshToken(rawToken) {
  const tokenHash = hashToken(rawToken);
  const token = await RefreshToken.findOne({ tokenHash });
  if (!token) return null;

  await RefreshToken.updateMany(
    { userId: token.userId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  await User.updateOne({ _id: token.userId }, { $inc: { tokenVersion: 1 } });
  return token;
}
