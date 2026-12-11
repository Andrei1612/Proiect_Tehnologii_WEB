import { USER_ROLES } from '../models/constants.js';
import { AppError } from '../utils/AppError.js';

export function authorizeRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(AppError.unauthorized('Authentication required', 'UNAUTHORIZED'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        AppError.forbidden(
          `Role '${req.user.role}' is not authorized to perform this action`,
          'FORBIDDEN_ROLE'
        )
      );
    }

    return next();
  };
}

export function assertOwnership(
  user,
  ownerId,
  {
    allowAdmin = true,
    message = 'You do not have permission to access this resource',
  } = {}
) {
  if (!user) {
    throw AppError.unauthorized('Authentication required', 'UNAUTHORIZED');
  }

  if (allowAdmin && user.role === USER_ROLES.ADMIN) {
    return true;
  }

  if (Number(user.id) !== Number(ownerId)) {
    throw AppError.forbidden(message, 'FORBIDDEN_RESOURCE');
  }

  return true;
}

export function requireOwnership(getOwnerId, options = {}) {
  return async (req, _res, next) => {
    try {
      const ownerId = await getOwnerId(req);
      assertOwnership(req.user, ownerId, options);
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
