import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const BCRYPT_COST = 10;

export async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, BCRYPT_COST);
}

export async function verifyPassword(plainPassword, passwordHash) {
  if (!plainPassword || !passwordHash) {
    return false;
  }
  return bcrypt.compare(plainPassword, passwordHash);
}

export function signAccessToken(user, options = {}) {
  const payload = {
    sub: String(user.id),
    role: user.role,
    email: user.email,
  };

  return jwt.sign(payload, options.secret || env.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: options.expiresIn || env.jwtExpiresIn,
  });
}

export function verifyAccessToken(token, options = {}) {
  return jwt.verify(token, options.secret || env.jwtSecret, {
    algorithms: ['HS256'],
  });
}

export function computeHmacSignature(payloadString, secret = env.webhookSecret) {
  return crypto
    .createHmac('sha256', secret)
    .update(payloadString, 'utf8')
    .digest('hex');
}

export function verifyHmacSignature(
  payloadString,
  providedSignature,
  secret = env.webhookSecret
) {
  if (typeof providedSignature !== 'string' || !providedSignature) {
    return false;
  }

  const expectedHex = computeHmacSignature(payloadString, secret);
  const providedBuf = Buffer.from(providedSignature, 'utf8');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}
