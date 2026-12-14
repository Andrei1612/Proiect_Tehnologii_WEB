import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createTestDatabase } from '../helpers/testDb.js';
import { createUserWithToken } from '../helpers/authHelper.js';
import { USER_ROLES, ORDER_STATUSES } from '../../src/models/constants.js';

describe('STA — POST /api/orders/:id/transition HTTP Integration Tests', () => {
  let db;
  let app;
  let admin;
  let sellerA;
  let sellerB;
  let customer1;
  let customer2;
  let productA;

  beforeEach(async () => {
    db = await createTestDatabase();
    app = createApp({ models: db });

    [admin, sellerA, sellerB, customer1, customer2] = await Promise.all([
      createUserWithToken(db, {
        name: 'Admin',
        email: 'admin@sta.local',
        role: USER_ROLES.ADMIN,
      }),
      createUserWithToken(db, {
        name: 'Seller A',
        email: 'sellerA@sta.local',
        role: USER_ROLES.SELLER,
      }),
      createUserWithToken(db, {
        name: 'Seller B',
        email: 'sellerB@sta.local',
        role: USER_ROLES.SELLER,
      }),
      createUserWithToken(db, {
        name: 'Customer 1',
        email: 'customer1@sta.local',
        role: USER_ROLES.CUSTOMER,
      }),
      createUserWithToken(db, {
        name: 'Customer 2',
        email: 'customer2@sta.local',
        role: USER_ROLES.CUSTOMER,
      }),
    ]);

    const category = await db.Category.create({
      name: 'Electronice',
      slug: 'electronice',
    });

    productA = await db.Product.create({
      sellerId: sellerA.user.id,
      categoryId: category.id,
      title: 'STA Test Headphones',
      description: 'Wireless headphones',
      priceCents: 20000,
      stock: 10,
      isActive: true,
    });
  });

  afterEach(async () => {
    if (db) {
      await db.close();
    }
  });

  async function placeOrderForCustomer1(quantity = 3) {
    await db.CartItem.create({
      customerId: customer1.user.id,
      productId: productA.id,
      quantity,
    });

    const checkoutRes = await request(app)
      .post('/api/orders/checkout')
      .set('Authorization', customer1.authHeader)
      .send({ shippingAddress: 'Str. STA nr. 10, București' });

    expect(checkoutRes.status).toBe(201);
    return checkoutRes.body.orders[0];
  }

  it('executes full valid lifecycle CREATED -> CONFIRMED -> PACKED -> SHIPPED -> DELIVERED with audit trail', async () => {
    const order = await placeOrderForCustomer1(2);
    expect((await db.Product.findByPk(productA.id)).stock).toBe(8);

    // 1. CREATED -> CONFIRMED (SELLER owner)
    const confirmRes = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', sellerA.authHeader)
      .set('Idempotency-Key', 'tr-confirm-1')
      .send({ toState: ORDER_STATUSES.CONFIRMED, reason: 'Stock verified' });

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.idempotent).toBe(false);
    expect(confirmRes.body.order.status).toBe(ORDER_STATUSES.CONFIRMED);

    // 2. CONFIRMED -> PACKED (SELLER owner)
    const packRes = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', sellerA.authHeader)
      .send({ toState: ORDER_STATUSES.PACKED, reason: 'Boxed and labelled' });

    expect(packRes.status).toBe(200);
    expect(packRes.body.order.status).toBe(ORDER_STATUSES.PACKED);

    // 3. PACKED -> SHIPPED fails with 422 before externalShipmentId is set
    const shipWithoutId = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', sellerA.authHeader)
      .send({ toState: ORDER_STATUSES.SHIPPED });

    expect(shipWithoutId.status).toBe(422);
    expect(shipWithoutId.body.error.code).toBe('TRANSITION_PRECONDITION_FAILED');
    expect((await db.Order.findByPk(order.id)).status).toBe(ORDER_STATUSES.PACKED);

    // Simulate shipment registration (done by dispatch in EXT Step 7)
    await db.Order.update(
      { externalShipmentId: 'shp-sta-001', externalSyncStatus: 'DISPATCHED' },
      { where: { id: order.id } }
    );

    // 4. PACKED -> SHIPPED succeeds now
    const shipRes = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', sellerA.authHeader)
      .send({ toState: ORDER_STATUSES.SHIPPED, reason: 'Handed to courier' });

    expect(shipRes.status).toBe(200);
    expect(shipRes.body.order.status).toBe(ORDER_STATUSES.SHIPPED);

    // 5. SELLER cannot mark DELIVERED (403), ADMIN can (200)
    const sellerDeliver = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', sellerA.authHeader)
      .send({ toState: ORDER_STATUSES.DELIVERED });

    expect(sellerDeliver.status).toBe(403);
    expect(sellerDeliver.body.error.code).toBe('FORBIDDEN_TRANSITION_ACTOR');

    const adminDeliver = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', admin.authHeader)
      .send({ toState: ORDER_STATUSES.DELIVERED, reason: 'Delivery confirmed' });

    expect(adminDeliver.status).toBe(200);
    expect(adminDeliver.body.order.status).toBe(ORDER_STATUSES.DELIVERED);

    // Verify complete OrderStateTransition audit trail (5 entries)
    const transitions = adminDeliver.body.order.transitions;
    expect(transitions).toHaveLength(5);
    expect(transitions.map((t) => `${t.fromState}->${t.toState}`)).toEqual([
      'null->CREATED',
      'CREATED->CONFIRMED',
      'CONFIRMED->PACKED',
      'PACKED->SHIPPED',
      'SHIPPED->DELIVERED',
    ]);
    expect(transitions[1].requestKey).toBe('tr-confirm-1');
    expect(transitions[1].actorId).toBe(sellerA.user.id);
    expect(transitions[4].actorRole).toBe(USER_ROLES.ADMIN);
  });

  it('rejects illegal transitions (409) without mutating DB or adding audit logs', async () => {
    const order = await placeOrderForCustomer1(1);

    // CREATED -> DELIVERED (skip states)
    const skipRes = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', admin.authHeader)
      .send({ toState: ORDER_STATUSES.DELIVERED });

    expect(skipRes.status).toBe(409);
    expect(skipRes.body.error.code).toBe('INVALID_STATE_TRANSITION');
    expect(skipRes.body.error.details[0]).toEqual({
      from: ORDER_STATUSES.CREATED,
      to: ORDER_STATUSES.DELIVERED,
      allowedNextStates: [ORDER_STATUSES.CONFIRMED, ORDER_STATUSES.CANCELLED],
    });

    // Move to SHIPPED and verify SHIPPED -> CANCELLED is rejected (409)
    await db.Order.update(
      {
        status: ORDER_STATUSES.SHIPPED,
        externalShipmentId: 'shp-sta-002',
      },
      { where: { id: order.id } }
    );

    const cancelShipped = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', customer1.authHeader)
      .send({ toState: ORDER_STATUSES.CANCELLED });

    expect(cancelShipped.status).toBe(409);
    expect(cancelShipped.body.error.code).toBe('INVALID_STATE_TRANSITION');

    // Move to DELIVERED and verify DELIVERED -> CANCELLED is rejected (409)
    await db.Order.update(
      { status: ORDER_STATUSES.DELIVERED },
      { where: { id: order.id } }
    );

    const cancelDelivered = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', admin.authHeader)
      .send({ toState: ORDER_STATUSES.CANCELLED });

    expect(cancelDelivered.status).toBe(409);
    expect(cancelDelivered.body.error.code).toBe('INVALID_STATE_TRANSITION');

    // Still only the initial checkout transition in audit log
    const auditCount = await db.OrderStateTransition.count({
      where: { orderId: order.id },
    });
    expect(auditCount).toBe(1);
  });

  it('rejects unauthorized actors and cross-seller / cross-customer attempts with 403', async () => {
    const order = await placeOrderForCustomer1(1);

    // CUSTOMER cannot confirm their own order
    const custConfirm = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', customer1.authHeader)
      .send({ toState: ORDER_STATUSES.CONFIRMED });
    expect(custConfirm.status).toBe(403);
    expect(custConfirm.body.error.code).toBe('FORBIDDEN_TRANSITION_ACTOR');

    // SELLER B (not owner) cannot confirm SELLER A's order
    const crossSeller = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', sellerB.authHeader)
      .send({ toState: ORDER_STATUSES.CONFIRMED });
    expect(crossSeller.status).toBe(403);
    expect(crossSeller.body.error.code).toBe('FORBIDDEN_TRANSITION_ACTOR');

    // CUSTOMER 2 (not owner) cannot cancel CUSTOMER 1's order
    const crossCustomer = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', customer2.authHeader)
      .send({ toState: ORDER_STATUSES.CANCELLED });
    expect(crossCustomer.status).toBe(403);
    expect(crossCustomer.body.error.code).toBe('FORBIDDEN_TRANSITION_ACTOR');

    // Confirm as SELLER A, then verify CUSTOMER 1 cannot transition CONFIRMED -> PACKED
    await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', sellerA.authHeader)
      .send({ toState: ORDER_STATUSES.CONFIRMED });

    const custPack = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', customer1.authHeader)
      .send({ toState: ORDER_STATUSES.PACKED });
    expect(custPack.status).toBe(403);
    expect(custPack.body.error.code).toBe('FORBIDDEN_TRANSITION_ACTOR');
  });

  it('restores stock atomically on cancellation and never double-restores on repeated/idempotent calls', async () => {
    const order = await placeOrderForCustomer1(3);
    // Stock went 10 -> 7 after checkout
    expect((await db.Product.findByPk(productA.id)).stock).toBe(7);

    // Move CREATED -> CONFIRMED first, then cancel from CONFIRMED
    const confirmRes = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', sellerA.authHeader)
      .send({ toState: ORDER_STATUSES.CONFIRMED });
    expect(confirmRes.status).toBe(200);

    // First cancel with Idempotency-Key
    const cancel1 = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', customer1.authHeader)
      .set('Idempotency-Key', 'cancel-key-001')
      .send({ toState: ORDER_STATUSES.CANCELLED, reason: 'Changed my mind' });

    expect(cancel1.status).toBe(200);
    expect(cancel1.body.idempotent).toBe(false);
    expect(cancel1.body.order.status).toBe(ORDER_STATUSES.CANCELLED);
    expect(cancel1.body.order.stockRestored).toBe(true);
    expect((await db.Product.findByPk(productA.id)).stock).toBe(10);

    // Repeat cancel with SAME Idempotency-Key -> 200 OK { idempotent: true }, stock stays 10
    const cancelReplay = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', customer1.authHeader)
      .set('Idempotency-Key', 'cancel-key-001')
      .send({ toState: ORDER_STATUSES.CANCELLED, reason: 'Changed my mind' });

    expect(cancelReplay.status).toBe(200);
    expect(cancelReplay.body.idempotent).toBe(true);
    expect(cancelReplay.body.order.status).toBe(ORDER_STATUSES.CANCELLED);
    expect((await db.Product.findByPk(productA.id)).stock).toBe(10);

    // Repeat cancel WITHOUT Idempotency-Key -> 409 ALREADY_IN_STATE, stock stays 10
    const cancelDupNoKey = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', customer1.authHeader)
      .send({ toState: ORDER_STATUSES.CANCELLED });

    expect(cancelDupNoKey.status).toBe(409);
    expect(cancelDupNoKey.body.error.code).toBe('ALREADY_IN_STATE');
    expect((await db.Product.findByPk(productA.id)).stock).toBe(10);

    // Cannot transition out of terminal state CANCELLED -> CONFIRMED (409)
    const reviveRes = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', admin.authHeader)
      .send({ toState: ORDER_STATUSES.CONFIRMED });

    expect(reviveRes.status).toBe(409);
    expect(reviveRes.body.error.code).toBe('INVALID_STATE_TRANSITION');

    // Audit log has exact 3 entries: null->CREATED, CREATED->CONFIRMED, CONFIRMED->CANCELLED
    const transitions = await db.OrderStateTransition.findAll({
      where: { orderId: order.id },
      order: [['id', 'ASC']],
    });
    expect(transitions).toHaveLength(3);
  });

  it('rejects arbitrary PUT/PATCH status updates (404) and invalid transition payloads (400)', async () => {
    const order = await placeOrderForCustomer1(1);

    const putRes = await request(app)
      .put(`/api/orders/${order.id}`)
      .set('Authorization', admin.authHeader)
      .send({ status: ORDER_STATUSES.DELIVERED });
    expect(putRes.status).toBe(404);

    const badBody = await request(app)
      .post(`/api/orders/${order.id}/transition`)
      .set('Authorization', admin.authHeader)
      .send({ toState: 'TELEPORTED' });
    expect(badBody.status).toBe(400);
    expect(badBody.body.error.code).toBe('VALIDATION_ERROR');

    const missingOrder = await request(app)
      .post('/api/orders/999999/transition')
      .set('Authorization', admin.authHeader)
      .send({ toState: ORDER_STATUSES.CONFIRMED });
    expect(missingOrder.status).toBe(404);
    expect(missingOrder.body.error.code).toBe('ORDER_NOT_FOUND');
  });
});
