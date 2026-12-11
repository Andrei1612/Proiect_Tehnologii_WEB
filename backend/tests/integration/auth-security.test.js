import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { createApp } from '../../src/app.js';
import { createTestDatabase } from '../helpers/testDb.js';
import { createUserWithToken } from '../helpers/authHelper.js';
import { USER_ROLES } from '../../src/models/constants.js';
import { signAccessToken } from '../../src/utils/crypto.js';
import { authenticate } from '../../src/middleware/auth.js';
import { authorizeRoles, requireOwnership } from '../../src/middleware/rbac.js';
import { validateQuery, validateParams } from '../../src/middleware/validate.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { redactSensitive } from '../../src/utils/logger.js';

describe('Authentication, RBAC, Ownership, Validation, and Negative Security Tests', () => {
  let db;
  let app;

  beforeEach(async () => {
    db = await createTestDatabase();
    app = createApp({ models: db, corsOrigin: 'http://localhost:5173' });
  });

  afterEach(async () => {
    if (db) {
      await db.close();
    }
  });

  describe('POST /api/auth/register', () => {
    it('registers a CUSTOMER with hashed password, returns JWT and never exposes passwordHash', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: '  Ana Popescu  ',
        email: '  Ana.Popescu@Example.com  ',
        password: 'StrongPassword123!',
        role: 'CUSTOMER',
      });

      expect(res.status).toBe(201);
      expect(typeof res.body.token).toBe('string');
      expect(res.body.user).toMatchObject({
        name: 'Ana Popescu',
        email: 'ana.popescu@example.com',
        role: USER_ROLES.CUSTOMER,
      });
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
      expect(JSON.stringify(res.body)).not.toContain('StrongPassword123!');

      // Verify password stored in DB is a bcrypt hash (cost >= 10), not plaintext
      const dbUser = await db.User.scope('withPassword').findOne({
        where: { email: 'ana.popescu@example.com' },
      });
      expect(dbUser.passwordHash).toMatch(/^\$2[aby]\$1[0-9]\$/);
      expect(dbUser.passwordHash).not.toBe('StrongPassword123!');
    });

    it('registers a SELLER when role is SELLER', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Tech Store',
        email: 'seller.new@example.com',
        password: 'SellerPassword123!',
        role: 'SELLER',
      });

      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe(USER_ROLES.SELLER);
      expect(res.body.user.passwordHash).toBeUndefined();
    });

    it('rejects duplicate email with 409 Conflict', async () => {
      await request(app).post('/api/auth/register').send({
        name: 'First User',
        email: 'dup@example.com',
        password: 'Password123!',
      });

      const res = await request(app).post('/api/auth/register').send({
        name: 'Second User',
        email: 'DUP@example.com',
        password: 'Password123!',
      });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
    });

    it('rejects self-registration with ADMIN role (400 VALIDATION_ERROR)', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Attacker',
        email: 'attacker@example.com',
        password: 'Password123!',
        role: 'ADMIN',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.some((d) => d.field === 'role')).toBe(true);
    });

    it('rejects invalid inputs (bad email, short password, missing name) with 400', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'A',
        email: 'not-an-email',
        password: '123',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      const fields = res.body.error.details.map((d) => d.field);
      expect(fields).toContain('name');
      expect(fields).toContain('email');
      expect(fields).toContain('password');
    });

    it('rejects malformed JSON payload with 400 INVALID_JSON', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .set('Content-Type', 'application/json')
        .send('{"email": "broken');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_JSON');
    });
  });

  describe('POST /api/auth/login', () => {
    it('authenticates valid credentials and excludes passwordHash', async () => {
      await createUserWithToken(db, {
        name: 'Login Customer',
        email: 'login@example.com',
        password: 'CorrectPassword123!',
        role: USER_ROLES.CUSTOMER,
      });

      const res = await request(app).post('/api/auth/login').send({
        email: 'LOGIN@example.com',
        password: 'CorrectPassword123!',
      });

      expect(res.status).toBe(200);
      expect(typeof res.body.token).toBe('string');
      expect(res.body.user.email).toBe('login@example.com');
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    });

    it('rejects wrong password with 401 INVALID_CREDENTIALS', async () => {
      await createUserWithToken(db, {
        email: 'customer@example.com',
        password: 'CorrectPassword123!',
      });

      const res = await request(app).post('/api/auth/login').send({
        email: 'customer@example.com',
        password: 'WrongPassword123!',
      });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('rejects unknown email with identical 401 INVALID_CREDENTIALS', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'nonexistent@example.com',
        password: 'SomePassword123!',
      });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('rejects missing or invalid login fields with 400', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'bad-email',
        password: '',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns authenticated user profile without passwordHash', async () => {
      const { authHeader, user } = await createUserWithToken(db, {
        name: 'Me User',
        email: 'me@example.com',
        role: USER_ROLES.SELLER,
      });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', authHeader);

      expect(res.status).toBe(200);
      expect(res.body.user.id).toBe(user.id);
      expect(res.body.user.email).toBe('me@example.com');
      expect(res.body.user.role).toBe(USER_ROLES.SELLER);
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    });

    it('rejects missing Authorization header with 401', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects malformed Authorization header with 401', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Basic dXNlcjpwYXNz');

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_TOKEN');
    });

    it('rejects tampered/invalid JWT token with 401', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalid.jwt.signature');

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_TOKEN');
    });

    it('rejects expired JWT token with 401 TOKEN_EXPIRED', async () => {
      const { user } = await createUserWithToken(db, { email: 'exp@example.com' });
      const expiredToken = signAccessToken(user, { expiresIn: '-1s' });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`);

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('TOKEN_EXPIRED');
    });

    it('rejects valid JWT if user no longer exists in DB (401)', async () => {
      const ghostToken = signAccessToken({
        id: 999999,
        role: USER_ROLES.CUSTOMER,
        email: 'ghost@example.com',
      });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${ghostToken}`);

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('RBAC, Ownership, Validation, Security Headers, CORS & Error Handling', () => {
    function createProtectedProbeApp() {
      const probeApp = express();
      probeApp.locals.models = db;
      probeApp.use(express.json());

      probeApp.get(
        '/seller-only',
        authenticate,
        authorizeRoles(USER_ROLES.SELLER, USER_ROLES.ADMIN),
        (req, res) => res.status(200).json({ ok: true, role: req.user.role })
      );

      probeApp.get(
        '/owned/:ownerId',
        authenticate,
        validateParams(z.object({ ownerId: z.coerce.number().int().positive() })),
        validateQuery(z.object({ page: z.coerce.number().int().min(1).default(1) })),
        requireOwnership((req) => req.validatedParams.ownerId),
        (req, res) =>
          res.status(200).json({
            ok: true,
            ownerId: req.validatedParams.ownerId,
            page: req.validatedQuery.page,
          })
      );

      probeApp.get('/boom', () => {
        throw new Error('Sensitive DB SQL leak SELECT * FROM Users');
      });

      probeApp.use(errorHandler);
      return probeApp;
    }

    it('enforces authorizeRoles (403 for unauthorized role, 200 for authorized role)', async () => {
      const probeApp = createProtectedProbeApp();
      const customer = await createUserWithToken(db, {
        email: 'c@example.com',
        role: USER_ROLES.CUSTOMER,
      });
      const seller = await createUserWithToken(db, {
        email: 's@example.com',
        role: USER_ROLES.SELLER,
      });

      const forbiddenRes = await request(probeApp)
        .get('/seller-only')
        .set('Authorization', customer.authHeader);
      expect(forbiddenRes.status).toBe(403);
      expect(forbiddenRes.body.error.code).toBe('FORBIDDEN_ROLE');

      const allowedRes = await request(probeApp)
        .get('/seller-only')
        .set('Authorization', seller.authHeader);
      expect(allowedRes.status).toBe(200);
      expect(allowedRes.body.ok).toBe(true);
    });

    it('enforces object-level ownership (403 cross-user, 200 owner and ADMIN)', async () => {
      const probeApp = createProtectedProbeApp();
      const sellerA = await createUserWithToken(db, {
        email: 'sellerA@example.com',
        role: USER_ROLES.SELLER,
      });
      const sellerB = await createUserWithToken(db, {
        email: 'sellerB@example.com',
        role: USER_ROLES.SELLER,
      });
      const admin = await createUserWithToken(db, {
        email: 'admin@example.com',
        role: USER_ROLES.ADMIN,
      });

      // Cross-seller forbidden
      const crossRes = await request(probeApp)
        .get(`/owned/${sellerA.user.id}`)
        .set('Authorization', sellerB.authHeader);
      expect(crossRes.status).toBe(403);
      expect(crossRes.body.error.code).toBe('FORBIDDEN_RESOURCE');

      // Owner allowed
      const ownerRes = await request(probeApp)
        .get(`/owned/${sellerA.user.id}?page=2`)
        .set('Authorization', sellerA.authHeader);
      expect(ownerRes.status).toBe(200);
      expect(ownerRes.body.page).toBe(2);

      // Admin allowed
      const adminRes = await request(probeApp)
        .get(`/owned/${sellerA.user.id}`)
        .set('Authorization', admin.authHeader);
      expect(adminRes.status).toBe(200);

      // Invalid params & query rejected with 400
      const invalidParamRes = await request(probeApp)
        .get('/owned/not-a-number')
        .set('Authorization', sellerA.authHeader);
      expect(invalidParamRes.status).toBe(400);
      expect(invalidParamRes.body.error.code).toBe('VALIDATION_ERROR');

      const invalidQueryRes = await request(probeApp)
        .get(`/owned/${sellerA.user.id}?page=-5`)
        .set('Authorization', sellerA.authHeader);
      expect(invalidQueryRes.status).toBe(400);
      expect(invalidQueryRes.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('sets helmet security headers and restricts CORS to configured origin', async () => {
      const allowedOriginRes = await request(app)
        .get('/api/health')
        .set('Origin', 'http://localhost:5173');

      expect(allowedOriginRes.status).toBe(200);
      expect(allowedOriginRes.headers['x-content-type-options']).toBe('nosniff');
      expect(allowedOriginRes.headers['access-control-allow-origin']).toBe(
        'http://localhost:5173'
      );

      const disallowedOriginRes = await request(app)
        .get('/api/health')
        .set('Origin', 'https://evil.example.com');

      expect(disallowedOriginRes.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('hides internal error messages and stack traces on 500 responses', async () => {
      const probeApp = createProtectedProbeApp();
      const res = await request(probeApp).get('/boom');

      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Internal server error',
          details: [],
        },
      });
      expect(JSON.stringify(res.body)).not.toContain('Sensitive DB SQL leak');
      expect(JSON.stringify(res.body)).not.toContain('at ');
    });

    it('redacts sensitive fields in logger helper', () => {
      const sanitized = redactSensitive({
        email: 'user@example.com',
        password: 'secret',
        passwordHash: '$2a$10$abc',
        nested: { authorization: 'Bearer xyz', token: 'tok' },
      });

      expect(sanitized.email).toBe('user@example.com');
      expect(sanitized.password).toBe('[REDACTED]');
      expect(sanitized.passwordHash).toBe('[REDACTED]');
      expect(sanitized.nested.authorization).toBe('[REDACTED]');
      expect(sanitized.nested.token).toBe('[REDACTED]');
    });
  });
});
