import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import bcrypt from 'bcryptjs';
import { createTestDatabase } from '../helpers/testDb.js';
import { seedDatabase } from '../../src/scripts/seed.js';
import {
  USER_ROLES,
  ORDER_STATUSES,
  EXTERNAL_SYNC_STATUSES,
  ACTOR_ROLES,
  CALLBACK_OUTCOMES,
  EXTERNAL_ERROR_TYPES,
} from '../../src/models/constants.js';

describe('Database schema, SQLite integrity constraints, and deterministic seed', () => {
  let db;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  afterEach(async () => {
    if (db) {
      await db.close();
    }
  });

  async function createBaseFixtures() {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    const seller = await db.User.create({
      email: 'seller@test.local',
      passwordHash,
      name: 'Test Seller',
      role: USER_ROLES.SELLER,
    });
    const customer = await db.User.create({
      email: 'customer@test.local',
      passwordHash,
      name: 'Test Customer',
      role: USER_ROLES.CUSTOMER,
    });
    const category = await db.Category.create({
      name: 'Electronice',
      slug: 'electronice',
      description: 'Produse electronice',
    });
    const product = await db.Product.create({
      sellerId: seller.id,
      categoryId: category.id,
      title: 'Căști Test',
      description: 'Descriere produs test',
      priceCents: 19900,
      stock: 10,
      isActive: true,
    });
    const order = await db.Order.create({
      customerId: customer.id,
      sellerId: seller.id,
      status: ORDER_STATUSES.CREATED,
      totalCents: 19900,
      shippingAddress: 'Str. Test nr. 1, București',
      idempotencyKey: 'chk-test-1',
    });

    return { seller, customer, category, product, order };
  }

  it('enables PRAGMA foreign_keys = ON on SQLite connections', async () => {
    const rows = await db.sequelize.query('PRAGMA foreign_keys;', {
      type: db.sequelize.QueryTypes.SELECT,
    });
    expect(rows[0].foreign_keys).toBe(1);
  });

  async function expectSqliteCheckFailure(promise) {
    let caughtError = null;
    try {
      await promise;
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).not.toBeNull();
    const nativeMessage = caughtError.parent?.message || caughtError.message || '';
    expect(nativeMessage).toMatch(/SQLITE_CONSTRAINT: CHECK constraint failed/i);
  }

  it('enforces CHECK(stock >= 0) and CHECK(priceCents > 0) at SQLite level', async () => {
    const { seller, category, product } = await createBaseFixtures();

    // Bypass Sequelize JS validation to prove SQLite enforces CHECK(stock >= 0)
    await expectSqliteCheckFailure(
      db.Product.create(
        {
          sellerId: seller.id,
          categoryId: category.id,
          title: 'Negative Stock Product',
          description: 'Should fail in SQLite',
          priceCents: 1000,
          stock: -1,
        },
        { validate: false }
      )
    );

    // Raw SQL update attempting negative stock must also fail
    await expectSqliteCheckFailure(
      db.sequelize.query('UPDATE Products SET stock = -5 WHERE id = ?', {
        replacements: [product.id],
      })
    );

    // priceCents <= 0 rejected by SQLite CHECK
    await expectSqliteCheckFailure(
      db.Product.create(
        {
          sellerId: seller.id,
          categoryId: category.id,
          title: 'Zero Price Product',
          description: 'Should fail in SQLite',
          priceCents: 0,
          stock: 5,
        },
        { validate: false }
      )
    );
  });

  it('enforces CHECK constraints on User.role, Order.status, and Order.externalSyncStatus', async () => {
    const { customer, seller } = await createBaseFixtures();

    await expectSqliteCheckFailure(
      db.User.create(
        {
          email: 'badrole@test.local',
          passwordHash: 'hash',
          name: 'Bad Role',
          role: 'SUPERADMIN',
        },
        { validate: false }
      )
    );

    await expectSqliteCheckFailure(
      db.Order.create(
        {
          customerId: customer.id,
          sellerId: seller.id,
          status: 'INVALID_STATUS',
          totalCents: 5000,
          shippingAddress: 'Str. Test 2',
        },
        { validate: false }
      )
    );

    await expectSqliteCheckFailure(
      db.Order.create(
        {
          customerId: customer.id,
          sellerId: seller.id,
          status: ORDER_STATUSES.CREATED,
          externalSyncStatus: 'BROKEN_SYNC',
          totalCents: 5000,
          shippingAddress: 'Str. Test 3',
        },
        { validate: false }
      )
    );
  });

  it('rejects duplicate ExternalCallbackLog.eventId via UNIQUE constraint (EXT)', async () => {
    const { order } = await createBaseFixtures();

    await db.ExternalCallbackLog.create({
      eventId: 'evt-unique-001',
      orderId: order.id,
      eventType: 'SHIPMENT_CONFIRMED',
      payloadJson: JSON.stringify({ eventId: 'evt-unique-001' }),
      outcome: CALLBACK_OUTCOMES.APPLIED,
    });

    await expect(
      db.ExternalCallbackLog.create({
        eventId: 'evt-unique-001',
        orderId: order.id,
        eventType: 'SHIPMENT_CONFIRMED',
        payloadJson: JSON.stringify({ eventId: 'evt-unique-001' }),
        outcome: CALLBACK_OUTCOMES.APPLIED,
      })
    ).rejects.toThrow(/Validation error|SQLITE_CONSTRAINT|UNIQUE constraint failed/i);
  });

  it('enforces composite UNIQUE(customerId, productId) on CartItem and UNIQUE keys on Order', async () => {
    const { customer, seller, product } = await createBaseFixtures();

    await db.CartItem.create({
      customerId: customer.id,
      productId: product.id,
      quantity: 2,
    });

    await expect(
      db.CartItem.create({
        customerId: customer.id,
        productId: product.id,
        quantity: 1,
      })
    ).rejects.toThrow(/Validation error|SQLITE_CONSTRAINT|UNIQUE constraint failed/i);

    // Duplicate Order.idempotencyKey must fail
    await expect(
      db.Order.create({
        customerId: customer.id,
        sellerId: seller.id,
        totalCents: 1000,
        shippingAddress: 'Str. Duplicate 1',
        idempotencyKey: 'chk-test-1',
      })
    ).rejects.toThrow(/Validation error|SQLITE_CONSTRAINT|UNIQUE constraint failed/i);

    // Multiple orders with NULL idempotencyKey and NULL externalShipmentId are allowed
    const orderA = await db.Order.create({
      customerId: customer.id,
      sellerId: seller.id,
      totalCents: 1000,
      shippingAddress: 'Str. Null Key A',
    });
    const orderB = await db.Order.create({
      customerId: customer.id,
      sellerId: seller.id,
      totalCents: 2000,
      shippingAddress: 'Str. Null Key B',
    });
    expect(orderA.id).not.toBe(orderB.id);
  });

  it('enforces FOREIGN KEY constraints and ON DELETE CASCADE rules', async () => {
    const { customer, seller, product, order } = await createBaseFixtures();

    // Non-existent categoryId must fail FK check
    await expect(
      db.Product.create({
        sellerId: seller.id,
        categoryId: 999999,
        title: 'Orphan Product',
        description: 'Invalid category FK',
        priceCents: 5000,
        stock: 3,
      })
    ).rejects.toThrow(/FOREIGN KEY constraint failed|SQLITE_CONSTRAINT/i);

    // Create child records for Order
    await db.OrderItem.create({
      orderId: order.id,
      productId: product.id,
      productTitleSnapshot: product.title,
      unitPriceCents: product.priceCents,
      quantity: 1,
    });
    await db.OrderStateTransition.create({
      orderId: order.id,
      fromState: null,
      toState: ORDER_STATUSES.CREATED,
      actorId: customer.id,
      actorRole: ACTOR_ROLES.CUSTOMER,
      reason: 'Created',
    });
    await db.ExternalCallLog.create({
      orderId: order.id,
      idempotencyKey: `order-dispatch-${order.id}`,
      attemptNumber: 1,
      httpStatus: 201,
      errorType: EXTERNAL_ERROR_TYPES.NONE,
      latencyMs: 42,
    });

    // Deleting Order cascades to OrderItems, OrderStateTransitions, ExternalCallLogs
    await order.destroy();
    expect(await db.OrderItem.count({ where: { orderId: order.id } })).toBe(0);
    expect(
      await db.OrderStateTransition.count({ where: { orderId: order.id } })
    ).toBe(0);
    expect(await db.ExternalCallLog.count({ where: { orderId: order.id } })).toBe(0);
  });

  it('excludes passwordHash from User defaultScope and JSON serialization', async () => {
    const { seller } = await createBaseFixtures();

    expect(seller.toJSON().passwordHash).toBeUndefined();

    const fetchedDefault = await db.User.findByPk(seller.id);
    expect(fetchedDefault.passwordHash).toBeUndefined();
    expect(fetchedDefault.toJSON().passwordHash).toBeUndefined();

    const fetchedWithPassword = await db.User.scope('withPassword').findByPk(
      seller.id
    );
    expect(fetchedWithPassword.passwordHash).toBeDefined();
    expect(fetchedWithPassword.toJSON().passwordHash).toBeUndefined();
  });

  it('seeds deterministic dataset (>=500 active products, >=100 orders) and is idempotent', async () => {
    const firstSummary = await seedDatabase(db, { silent: true });
    expect(firstSummary.categories).toBe(10);
    expect(firstSummary.admins).toBe(1);
    expect(firstSummary.sellers).toBe(10);
    expect(firstSummary.customers).toBe(20);
    expect(firstSummary.products).toBeGreaterThanOrEqual(500);
    expect(firstSummary.activeProducts).toBeGreaterThanOrEqual(500);
    expect(firstSummary.orders).toBeGreaterThanOrEqual(100);

    // Check demo credentials & bcrypt hashes
    const demoSeller = await db.User.scope('withPassword').findOne({
      where: { email: 'seller1@marketplace.local' },
    });
    expect(demoSeller).not.toBeNull();
    expect(await bcrypt.compare('Seller123!', demoSeller.passwordHash)).toBe(true);

    const demoCustomer = await db.User.scope('withPassword').findOne({
      where: { email: 'customer1@marketplace.local' },
    });
    expect(demoCustomer).not.toBeNull();
    expect(await bcrypt.compare('Customer123!', demoCustomer.passwordHash)).toBe(
      true
    );

    const demoAdmin = await db.User.scope('withPassword').findOne({
      where: { email: 'admin@marketplace.local' },
    });
    expect(demoAdmin).not.toBeNull();
    expect(await bcrypt.compare('Admin123!', demoAdmin.passwordHash)).toBe(true);

    // Check all 6 order states are represented and every order has items + transitions
    const orders = await db.Order.findAll({
      include: [
        { model: db.OrderItem, as: 'items' },
        { model: db.OrderStateTransition, as: 'transitions' },
      ],
    });
    const presentStatuses = new Set(orders.map((o) => o.status));
    for (const status of Object.values(ORDER_STATUSES)) {
      expect(presentStatuses.has(status)).toBe(true);
    }
    for (const order of orders) {
      expect(order.items.length).toBeGreaterThanOrEqual(1);
      expect(order.transitions.length).toBeGreaterThanOrEqual(1);
      expect(order.transitions[0].fromState).toBeNull();
      expect(order.transitions[0].toState).toBe(ORDER_STATUSES.CREATED);
    }

    // Re-running seed must be idempotent and deterministic
    const firstProductTitle = (
      await db.Product.findOne({ order: [['id', 'ASC']] })
    ).title;
    const secondSummary = await seedDatabase(db, { silent: true });
    const secondProductTitle = (
      await db.Product.findOne({ order: [['id', 'ASC']] })
    ).title;

    expect(secondSummary).toEqual(firstSummary);
    expect(secondProductTitle).toBe(firstProductTitle);
  });
});
