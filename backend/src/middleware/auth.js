import { models as defaultModels } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { verifyAccessToken } from '../utils/crypto.js';

export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string') {
      return next(AppError.unauthorized('Missing Authorization header', 'UNAUTHORIZED'));
    }

    const parts = authHeader.trim().split(/\s+/);
    if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
      return next(
        AppError.unauthorized(
          'Invalid Authorization header format. Expected: Bearer <token>',
          'INVALID_TOKEN'
        )
      );
    }

    const token = parts[1];
    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return next(AppError.unauthorized('Authentication token has expired', 'TOKEN_EXPIRED'));
      }
      return next(AppError.unauthorized('Invalid authentication token', 'INVALID_TOKEN'));
    }

    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      return next(AppError.unauthorized('Invalid token subject', 'INVALID_TOKEN'));
    }

    const activeModels = req.app.locals.models || defaultModels;
    const user = await activeModels.User.findByPk(userId);
    if (!user) {
      return next(AppError.unauthorized('Authenticated user not found', 'UNAUTHORIZED'));
    }

    req.user = user.toJSON();
    return next();
  } catch (err) {
    return next(err);
  }
}
