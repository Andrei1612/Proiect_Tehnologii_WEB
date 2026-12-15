import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { beforeAll, afterAll, beforeEach, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createSimulatorApp } from '../../../simulator/src/app.js';
import { createTestDatabase } from '../helpers/testDb.js';
import { createUserWithToken } from '../helpers/authHelper.js';
import { computeHmacSignature } from '../../src/utils/crypto.js';

const secret = randomUUID();
const sleep = vi.fn(async () => {});
const url = server => 'http://127.0.0.1:' + server.address().port;
let db, api, simulator, seller, other, customer, product, order;

beforeAll(async () => {
  db = await createTestDatabase();
  seller = await createUserWithToken(db, { role: 'SELLER', email: 'seller@ext.local' });
  other = await createUserWithToken(db, { role: 'SELLER', email: 'other@ext.local' });
  customer = await createUserWithToken(db);
  const category = await db.Category.create({ name: 'Audio', slug: 'audio' });
  product = await db.Product.create({
    categoryId: category.id, sellerId: seller.user.id, title: 'Headphones',
    description: 'Wireless headphones', priceCents: 500, stock: 10,
  });

  const app = createApp({ models: db, delivery: {
    webhookSecret: secret, externalTimeoutMs: 150, externalMaxRetries: 3, sleep,
  } });
  api = app.listen(0, '127.0.0.1');
  await once(api, 'listening');
  simulator = createSimulatorApp({ backendPublicUrl: url(api), webhookSecret: secret })
    .listen(0, '127.0.0.1');
  await once(simulator, 'listening');
  Object.assign(app.locals.delivery, { simulatorUrl: url(simulator), backendPublicUrl: url(api) });
});

afterAll(async () => {
  for (const server of [api, simulator]) {
    server?.close();
    server?.closeAllConnections();
  }
  await db?.close();
});

beforeEach(async () => {
  sleep.mockClear();
  await request(simulator).post('/_control/reset').expect(200);
  order = await db.Order.create({
    customerId: customer.user.id, sellerId: seller.user.id, status: 'PACKED',
    totalCents: 500, shippingAddress: 'Strada Exemplu 10',
  });
  await db.OrderItem.create({
    orderId: order.id, productId: product.id, quantity: 1,
    productTitleSnapshot: product.title, unitPriceCents: product.priceCents,
  });
});

const faults = (mode, options = {}) => request(simulator).post('/_control/faults')
  .send({ mode, ...options }).expect(200);
const dispatch = (user = seller) => request(api).post('/api/orders/' + order.id + '/dispatch')
  .set('Authorization', user.authHeader);
const logs = () => db.ExternalCallLog.findAll({ where: { orderId: order.id }, order: [['id', 'ASC']] });
const trigger = payload => request(simulator)
  .post('/shipments/' + order.externalShipmentId + '/trigger-callback').send(payload).expect(200);

it('500 exhausts retries without advancing STA, then recovers with a stable key', async () => {
  await faults('SERVER_ERROR_500');
  await dispatch().expect(502);
  expect(await order.reload()).toMatchObject({
    status: 'PACKED', externalSyncStatus: 'FAILED_PERMANENT', externalAttempts: 4,
    lastExternalError: 'SERVER_5XX', externalShipmentId: null,
  });
  expect((await logs()).map(row => [row.attemptNumber, row.httpStatus]))
    .toEqual([[1, 500], [2, 500], [3, 500], [4, 500]]);
  expect(sleep).toHaveBeenCalledTimes(3);
  await faults('NONE');
  await dispatch().expect(200);
  expect((await dispatch().expect(200)).body.idempotent).toBe(true);
  const rows = await logs();
  expect(rows).toHaveLength(5);
  expect(rows.every(row => row.idempotencyKey === 'order-dispatch-' + order.id)).toBe(true);
});

it('429 honors Retry-After twice then accepts attempt 3', async () => {
  await faults('FAIL_FIRST_N', { failFirstN: 2, statusCode: 429 });
  await dispatch().expect(200);
  expect(sleep.mock.calls).toEqual([[1000], [1000]]);
  expect((await logs()).map(row => row.httpStatus)).toEqual([429, 429, 201]);
  expect(await order.reload()).toMatchObject({
    status: 'PACKED', externalSyncStatus: 'DISPATCHED', externalAttempts: 3,
    externalShipmentId: expect.any(String), lastExternalError: null,
  });
});

it('aborts slow responses and limits timeout retries', async () => {
  await faults('TIMEOUT', { delayMs: 2000 });
  await dispatch().expect(504);
  const rows = await logs();
  expect(rows).toHaveLength(4);
  expect(rows.every(row => row.errorType === 'TIMEOUT' && row.latencyMs < 2000)).toBe(true);
  expect(await order.reload()).toMatchObject({ status: 'PACKED', externalSyncStatus: 'FAILED_PERMANENT' });
});

it('400 fails immediately', async () => {
  await faults('BAD_REQUEST_400');
  await dispatch().expect(502);
  expect(await logs()).toMatchObject([{ httpStatus: 400, errorType: 'CLIENT_4XX' }]);
  expect(sleep).not.toHaveBeenCalled();
});

it('replays a shipment key and restricts callbacks to the configured backend', async () => {
  const body = {
    orderId: order.id, sellerId: seller.user.id, shippingAddress: order.shippingAddress,
    items: [{ productId: product.id, quantity: 1 }], callbackUrl: url(api) + '/api/webhooks/delivery',
  };
  const post = () => request(simulator).post('/shipments').set('Idempotency-Key', 'test-key');
  await request(simulator).post('/shipments').send(body).expect(400);
  await post().send({ ...body, callbackUrl: url(simulator) }).expect(400);
  await post().set('X-Fault-Mode', 'RATE_LIMIT_429').send(body).expect('Retry-After', '1').expect(429);
  const first = await post().send(body).expect(201);
  expect((await post().send(body).expect(201)).body).toEqual(first.body);
});

it('checks shipment ownership and applies a signed confirmation to a linked order', async () => {
  const shipmentId = randomUUID();
  await order.update({ status: 'CREATED', externalShipmentId: shipmentId });
  const post = id => {
    const body = JSON.stringify({
      eventId: randomUUID(), orderId: order.id, shipmentId: id, eventType: 'SHIPMENT_CONFIRMED',
    }, null, 2);
    return request(api).post('/api/webhooks/delivery').type('json')
      .set('X-Webhook-Signature', computeHmacSignature(body, secret)).send(body);
  };
  await post(randomUUID()).expect(409);
  await post(shipmentId).expect(200);
  expect((await order.reload()).status).toBe('CONFIRMED');
});

it('applies one dispatch for 3 sequential + 5 concurrent copies and one concurrent delivery', async () => {
  await dispatch().expect(200);
  await order.reload();
  const event = { eventId: randomUUID(), eventType: 'SHIPMENT_DISPATCHED' };
  const first = await trigger({ ...event, duplicateCount: 3 });
  const next = await trigger({ ...event, duplicateCount: 5, concurrent: true });
  const results = [...first.body.results, ...next.body.results];
  expect(results.every(r => r.status === 200)).toBe(true);
  expect(results.map(r => r.body.status)).toEqual(['applied', ...Array(7).fill('duplicate_ignored')]);
  expect((await order.reload()).status).toBe('SHIPPED');
  expect(await db.ExternalCallbackLog.count({ where: { eventId: event.eventId } })).toBe(1);
  const delivery = await trigger({ eventType: 'SHIPMENT_DELIVERED', duplicateCount: 5, concurrent: true });
  expect(delivery.body.results.filter(r => r.body.status === 'applied')).toHaveLength(1);
  expect((await order.reload()).status).toBe('DELIVERED');
  expect((await product.reload()).stock).toBe(10);
  const transitions = await db.OrderStateTransition.findAll({ where: { orderId: order.id }, order: [['id', 'ASC']] });
  expect(transitions.map(t => t.toState)).toEqual(['SHIPPED', 'DELIVERED']);
  expect(transitions.every(t => t.actorRole === 'EXTERNAL_SYSTEM')).toBe(true);
});

it('rejects missing or invalid HMAC before validation and checks signed payloads', async () => {
  const post = () => request(api).post('/api/webhooks/delivery').type('json');
  await post().send('{}').expect(401);
  await post().set('X-Webhook-Signature', 'a'.repeat(64)).send('{}').expect(401);
  await post().set('X-Webhook-Signature', computeHmacSignature('{}', secret)).send('{}').expect(400);
  expect(await db.ExternalCallbackLog.count({ where: { orderId: order.id } })).toBe(0);
});

it('commits the rejection of an out-of-order callback', async () => {
  await dispatch().expect(200);
  await order.reload();
  const eventId = randomUUID();
  const response = await trigger({ eventId, eventType: 'SHIPMENT_DELIVERED' });
  expect(response.body.results[0].status).toBe(409);
  expect(await db.ExternalCallbackLog.findOne({ where: { eventId } }))
    .toMatchObject({ outcome: 'IGNORED_ILLEGAL_STATE' });
  expect((await order.reload()).status).toBe('PACKED');
});

it('rejects customers, other sellers and orders that are not packed', async () => {
  await dispatch(customer).expect(403);
  await dispatch(other).expect(403);
  await order.update({ status: 'CREATED' });
  await dispatch().expect(409);
  expect(await logs()).toHaveLength(0);
});
