import { USER_ROLES } from '../../src/models/constants.js';
import { hashPassword, signAccessToken } from '../../src/utils/crypto.js';

export async function createUserWithToken(
  db,
  {
    name = 'Test User',
    email = 'user@test.local',
    password = 'Password123!',
    role = USER_ROLES.CUSTOMER,
  } = {}
) {
  const passwordHash = await hashPassword(password);
  const user = await db.User.create({
    name,
    email: email.trim().toLowerCase(),
    passwordHash,
    role,
  });
  const token = signAccessToken(user);

  return {
    user: user.toJSON(),
    token,
    authHeader: `Bearer ${token}`,
  };
}
