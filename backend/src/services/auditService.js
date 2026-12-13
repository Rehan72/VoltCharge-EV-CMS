import { AuditLog } from '../models/index.js';

export async function recordAudit({
  organizationId,
  user = null,
  action,
  resourceType,
  resourceId = null,
  details = {},
  ipAddress = null,
  status = 'Success',
}) {
  try {
    if (!organizationId) return null;
    return await AuditLog.create({
      organizationId,
      actorId: user?._id || user?.id || null,
      actorName: user?.name || 'System',
      actorEmail: user?.email || 'system@voltcharge.io',
      actorRole: user?.role || 'System',
      action,
      resourceType,
      resourceId: resourceId ? resourceId.toString() : null,
      details,
      ipAddress,
      status,
    });
  } catch (err) {
    console.error('[AuditLog] Failed to write audit record:', err.message);
    return null;
  }
}
