import { ApiError } from '../utils/ApiError.js';
import { ROLES } from '../constants/roles.js';

export function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required.'));
    }
    if (req.user.role === ROLES.SUPER_ADMIN || allowedRoles.includes(req.user.role)) {
      return next();
    }
    return next(
      new ApiError(403, `Access denied. Role '${req.user.role}' is not permitted for this operation.`)
    );
  };
}

export function requirePermission(...requiredPermissions) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required.'));
    }
    if (req.user.role === ROLES.SUPER_ADMIN) {
      return next();
    }
    const userPerms = req.user.permissions || [];
    const hasAll = requiredPermissions.every((perm) => userPerms.includes(perm));
    if (!hasAll) {
      return next(
        new ApiError(
          403,
          `Missing required permission(s): ${requiredPermissions.join(', ')}`
        )
      );
    }
    return next();
  };
}
