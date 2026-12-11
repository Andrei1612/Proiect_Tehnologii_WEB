import { models as defaultModels, USER_ROLES } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { hashPassword, verifyPassword, signAccessToken } from '../utils/crypto.js';

const SELF_REGISTER_ROLES = new Set([USER_ROLES.CUSTOMER, USER_ROLES.SELLER]);

export async function registerUser(
  { name, email, password, role = USER_ROLES.CUSTOMER },
  activeModels = defaultModels
) {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedName = name.trim();

  if (!SELF_REGISTER_ROLES.has(role)) {
    throw AppError.badRequest(
      'Self-registration is only allowed for CUSTOMER or SELLER roles',
      [{ field: 'role', message: 'Role must be CUSTOMER or SELLER' }],
      'VALIDATION_ERROR'
    );
  }

  const existingUser = await activeModels.User.findOne({
    where: { email: normalizedEmail },
  });

  if (existingUser) {
    throw AppError.conflict(
      'An account with this email already exists',
      'EMAIL_ALREADY_EXISTS'
    );
  }

  const passwordHash = await hashPassword(password);

  const user = await activeModels.User.create({
    name: normalizedName,
    email: normalizedEmail,
    passwordHash,
    role,
  });

  const token = signAccessToken(user);
  return {
    token,
    user: user.toJSON(),
  };
}

export async function loginUser({ email, password }, activeModels = defaultModels) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await activeModels.User.scope('withPassword').findOne({
    where: { email: normalizedEmail },
  });

  const isPasswordValid = user
    ? await verifyPassword(password, user.passwordHash)
    : false;

  if (!user || !isPasswordValid) {
    throw AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const token = signAccessToken(user);
  return {
    token,
    user: user.toJSON(),
  };
}

export async function getCurrentUser(userId, activeModels = defaultModels) {
  const user = await activeModels.User.findByPk(userId);
  if (!user) {
    throw AppError.unauthorized('Authenticated user not found', 'UNAUTHORIZED');
  }
  return user.toJSON();
}
