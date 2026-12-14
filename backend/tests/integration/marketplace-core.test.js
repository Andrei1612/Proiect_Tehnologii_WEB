import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createTestDatabase } from '../helpers/testDb.js';
import { createUserWithToken } from '../helpers/authHelper.js';
import { USER_ROLES, ORDER_STATUSES } from '../../src/models/constants.js';

describe('Marketplace Core API (Categories, Products, Cart, Atomic Checkout, Orders)', () => {
  let db;
  let app;
  let admin;
  let sellerA;
  let sellerB;
  let customer1;
  let customer2;
  let catElectronics;
  let catBooks;

  beforeEach(async () => {
    db = await createTestDatabase();
    app = createApp({ models: db });

    [admin, sellerA, sellerB, customer1, customer2] = await Promise.all([
      createUserWithToken(db, {
        name: 'Admin',
        email: 'admin@test.local',
        role: USER_ROLES.ADMIN,
      }),
      createUserWithToken(db, {
        name: 'Seller A',
        email: 'sellerA@test.local',
        role: USER_ROLES.SELLER,
      }),
      createUserWithToken(db, {
        name: 'Seller B',
        email: 'sellerB@test.local',
        role: USER_ROLES.SELLER,
      }),
      createUserWithToken(db, {
        name: 'Customer 1',
        email: 'customer1@test.local',
        role: USER_ROLES.CUSTOMER,
      }),
      createUserWithToken(db, {
        name: 'Customer 2',
        email: 'customer2@test.local',
        role: USER_ROLES.CUSTOMER,
      }),
    ]);

    catElectronics = await db.Category.create({
      name: 'Electronice',
      slug: 'electronice',
      description: 'Gadgeturi și accesorii',
    });
    catBooks = await db.Category.create({
      name: 'Cărți',
      slug: 'carti',
      description: 'Cărți tehnice',
    });
  });

  afterEach(async () => {
    if (db) {
      await db.close();
    }
  });

  describe('Categories (/api/categories)', () => {
    it('lists categories publicly ordered alphabetically', async () => {
      const res = await request(app).get('/api/categories');
      expect(res.status).toBe(200);
      expect(res.body.data.map((c) => c.slug)).toEqual(['carti', 'electronice']);
    });

    it('allows SELLER/ADMIN to create category with auto-slug and rejects CUSTOMER (403) & duplicates (409)', async () => {
      const custRes = await request(app)
        .post('/api/categories')
        .set('Authorization', customer1.authHeader)
        .send({ name: 'Sport & Outdoor' });
      expect(custRes.status).toBe(403);

      const createRes = await request(app)
        .post('/api/categories')
        .set('Authorization', sellerA.authHeader)
        .send({ name: 'Casă & Grădină', description: 'Decor interior' });
      expect(createRes.status).toBe(201);
      expect(createRes.body.category.slug).toBe('casa-gradina');

      const dupRes = await request(app)
        .post('/api/categories')
        .set('Authorization', admin.authHeader)
        .send({ name: 'Casă & Grădină' });
      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error.code).toBe('CATEGORY_ALREADY_EXISTS');
    });
  });

  describe('Products CRUD, Filtering, Sorting, Pagination & Ownership (/api/products)', () => {
    it('supports search, filtering, sorting, pagination and excludes inactive products by default', async () => {
      await db.Product.bulkCreate([
        {
          sellerId: sellerA.user.id,
          categoryId: catElectronics.id,
          title: 'Alpha Headphones Pro',
          description: 'Wireless ANC headphones',
          priceCents: 25000,
          stock: 12,
          isActive: true,
        },
        {
          sellerId: sellerA.user.id,
          categoryId: catElectronics.id,
          title: 'Beta Mouse Wireless',
          description: 'Ergonomic mouse',
          priceCents: 12000,
          stock: 0,
          isActive: true,
        },
        {
          sellerId: sellerB.user.id,
          categoryId: catElectronics.id,
          title: 'Gamma Monitor 4K',
          description: 'IPS display wireless dock',
          priceCents: 89000,
          stock: 5,
          isActive: true,
        },
        {
          sellerId: sellerB.user.id,
          categoryId: catBooks.id,
          title: 'Distributed Systems Book',
          description: 'Architecture guide',
          priceCents: 9500,
          stock: 20,
          isActive: true,
        },
        {
          sellerId: sellerA.user.id,
          categoryId: catElectronics.id,
          title: 'Archived Wireless Device',
          description: 'Inactive item',
          priceCents: 15000,
          stock: 8,
          isActive: false,
        },
      ]);

      // Combined filters: categoryId + minPrice + maxPrice + inStock + sortBy priceCents asc
      const filtered = await request(app).get(
        `/api/products?categoryId=${catElectronics.id}&minPrice=10000&maxPrice=90000&inStock=true&sortBy=priceCents&sortOrder=asc&page=1&limit=1`
      );
      expect(filtered.status).toBe(200);
      expect(filtered.body.meta).toEqual({
        total: 2,
        page: 1,
        limit: 1,
        totalPages: 2,
      });
      expect(filtered.body.data).toHaveLength(1);
      expect(filtered.body.data[0].title).toBe('Alpha Headphones Pro');
      expect(filtered.body.data[0].seller.passwordHash).toBeUndefined();

      // Page 2
      const page2 = await request(app).get(
        `/api/products?categoryId=${catElectronics.id}&inStock=true&sortBy=priceCents&sortOrder=asc&page=2&limit=1`
      );
      expect(page2.status).toBe(200);
      expect(page2.body.data[0].title).toBe('Gamma Monitor 4K');

      // Case-insensitive search across title/description excludes inactive
      const searchRes = await request(app).get('/api/products?search=WIRELESS');
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.meta.total).toBe(3);

      // inStock=false returns out-of-stock active products only
      const outOfStockRes = await request(app).get('/api/products?inStock=false');
      expect(outOfStockRes.status).toBe(200);
      expect(outOfStockRes.body.data.map((p) => p.title)).toEqual([
        'Beta Mouse Wireless',
      ]);

      // includeInactive=true returns archived item too
      const withInactive = await request(app).get(
        `/api/products?sellerId=${sellerA.user.id}&includeInactive=true`
      );
      expect(withInactive.status).toBe(200);
      expect(withInactive.body.meta.total).toBe(3);

      // minPrice > maxPrice rejected with 400
      const invalidRange = await request(app).get(
        '/api/products?minPrice=50000&maxPrice=10000'
      );
      expect(invalidRange.status).toBe(400);
      expect(invalidRange.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('enforces seller ownership on create/update/delete and soft-deletes ordered products', async () => {
      // CUSTOMER cannot create products
      const custCreate = await request(app)
        .post('/api/products')
        .set('Authorization', customer1.authHeader)
        .send({
          categoryId: catElectronics.id,
          title: 'Illegal Product',
          description: 'Customer should be rejected',
          priceCents: 1000,
          stock: 5,
        });
      expect(custCreate.status).toBe(403);

      // SELLER A creates product; spoofed sellerId is ignored
      const createRes = await request(app)
        .post('/api/products')
        .set('Authorization', sellerA.authHeader)
        .send({
          categoryId: catElectronics.id,
          sellerId: sellerB.user.id,
          title: 'Seller A Keyboard',
          description: 'Mechanical keyboard RGB',
          priceCents: 35000,
          stock: 10,
        });
      expect(createRes.status).toBe(201);
      const productId = createRes.body.product.id;
      expect(createRes.body.product.sellerId).toBe(sellerA.user.id);

      // SELLER B cannot update or delete SELLER A's product
      const crossPatch = await request(app)
        .patch(`/api/products/${productId}`)
        .set('Authorization', sellerB.authHeader)
        .send({ priceCents: 100 });
      expect(crossPatch.status).toBe(403);
      expect(crossPatch.body.error.code).toBe('FORBIDDEN_RESOURCE');

      const crossDelete = await request(app)
        .delete(`/api/products/${productId}`)
        .set('Authorization', sellerB.authHeader);
      expect(crossDelete.status).toBe(403);

      // Owner SELLER A can update
      const ownerPatch = await request(app)
        .patch(`/api/products/${productId}`)
        .set('Authorization', sellerA.authHeader)
        .send({ priceCents: 32000, stock: 15 });
      expect(ownerPatch.status).toBe(200);
      expect(ownerPatch.body.product.priceCents).toBe(32000);
      expect(ownerPatch.body.product.stock).toBe(15);

      // Hard-delete works when product is not in any OrderItem
      const unusedProduct = await db.Product.create({
        sellerId: sellerA.user.id,
        categoryId: catElectronics.id,
        title: 'Unused Item',
        description: 'Will be hard deleted',
        priceCents: 5000,
        stock: 3,
      });
      const hardDelRes = await request(app)
        .delete(`/api/products/${unusedProduct.id}`)
        .set('Authorization', sellerA.authHeader);
      expect(hardDelRes.status).toBe(200);
      expect(hardDelRes.body.softDeleted).toBe(false);
      expect(await db.Product.findByPk(unusedProduct.id)).toBeNull();

      // Create an OrderItem referencing productId, then DELETE must soft-delete (isActive=false)
      const order = await db.Order.create({
        customerId: customer1.user.id,
        sellerId: sellerA.user.id,
        totalCents: 32000,
        shippingAddress: 'Str. Exemplu nr. 10, București',
      });
      await db.OrderItem.create({
        orderId: order.id,
        productId,
        productTitleSnapshot: 'Seller A Keyboard',
        unitPriceCents: 32000,
        quantity: 1,
      });

      const softDelRes = await request(app)
        .delete(`/api/products/${productId}`)
        .set('Authorization', sellerA.authHeader);
      expect(softDelRes.status).toBe(200);
      expect(softDelRes.body.softDeleted).toBe(true);
      expect(softDelRes.body.product.isActive).toBe(false);

      // Hidden from default public listing, still preserved in DB
      const publicList = await request(app).get('/api/products');
      expect(publicList.body.data.find((p) => p.id === productId)).toBeUndefined();
      expect(await db.Product.findByPk(productId)).not.toBeNull();
    });
  });

  describe('Cart Management (/api/cart)', () => {
    it('supports add, increment, patch, remove, clear and enforces CUSTOMER role + stock checks', async () => {
      const product = await db.Product.create({
        sellerId: sellerA.user.id,
        categoryId: catElectronics.id,
        title: 'USB-C Hub',
        description: '7-in-1 aluminum hub',
        priceCents: 15000,
        stock: 5,
      });

      // SELLER cannot use cart
      const sellerCartRes = await request(app)
        .get('/api/cart')
        .set('Authorization', sellerA.authHeader);
      expect(sellerCartRes.status).toBe(403);

      // Add 2 items
      const add1 = await request(app)
        .post('/api/cart/items')
        .set('Authorization', customer1.authHeader)
        .send({ productId: product.id, quantity: 2 });
      expect(add1.status).toBe(201);
      expect(add1.body.cart.summary).toEqual({
        itemCount: 1,
        totalQuantity: 2,
        subtotalCents: 30000,
      });

      // Increment by 2 -> total 4
      const add2 = await request(app)
        .post('/api/cart/items')
        .set('Authorization', customer1.authHeader)
        .send({ productId: product.id, quantity: 2 });
      expect(add2.status).toBe(200);
      expect(add2.body.item.quantity).toBe(4);

      // Exceeding stock (4 + 2 = 6 > 5) rejected with 409
      const overStock = await request(app)
        .post('/api/cart/items')
        .set('Authorization', customer1.authHeader)
        .send({ productId: product.id, quantity: 2 });
      expect(overStock.status).toBe(409);
      expect(overStock.body.error.code).toBe('INSUFFICIENT_STOCK');

      // Patch quantity to 3
      const patchRes = await request(app)
        .patch(`/api/cart/items/${product.id}`)
        .set('Authorization', customer1.authHeader)
        .send({ quantity: 3 });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.cart.summary.subtotalCents).toBe(45000);

      // Delete item
      const delItemRes = await request(app)
        .delete(`/api/cart/items/${product.id}`)
        .set('Authorization', customer1.authHeader);
      expect(delItemRes.status).toBe(200);
      expect(delItemRes.body.cart.items).toHaveLength(0);

      // Add again and clear entire cart
      await request(app)
        .post('/api/cart/items')
        .set('Authorization', customer1.authHeader)
        .send({ productId: product.id, quantity: 1 });
      const clearRes = await request(app)
        .delete('/api/cart')
        .set('Authorization', customer1.authHeader);
      expect(clearRes.status).toBe(200);
      expect(clearRes.body.cleared).toBe(true);
      expect(clearRes.body.removedCount).toBe(1);
    });
  });

  describe('Atomic Checkout, Idempotency & Order IDOR Protection (/api/orders)', () => {
    it('groups multi-seller cart atomically, deducts stock, records initial transition, and supports idempotent retry', async () => {
      const prodA1 = await db.Product.create({
        sellerId: sellerA.user.id,
        categoryId: catElectronics.id,
        title: 'Seller A Mouse',
        description: 'Gaming mouse',
        priceCents: 10000,
        stock: 5,
      });
      const prodA2 = await db.Product.create({
        sellerId: sellerA.user.id,
        categoryId: catElectronics.id,
        title: 'Seller A Pad',
        description: 'XL desk pad',
        priceCents: 5000,
        stock: 8,
      });
      const prodB1 = await db.Product.create({
        sellerId: sellerB.user.id,
        categoryId: catBooks.id,
        title: 'Seller B Book',
        description: 'Clean architecture',
        priceCents: 12000,
        stock: 3,
      });

      await db.CartItem.bulkCreate([
        { customerId: customer1.user.id, productId: prodA1.id, quantity: 2 },
        { customerId: customer1.user.id, productId: prodA2.id, quantity: 1 },
        { customerId: customer1.user.id, productId: prodB1.id, quantity: 1 },
      ]);

      const checkoutRes = await request(app)
        .post('/api/orders/checkout')
        .set('Authorization', customer1.authHeader)
        .set('Idempotency-Key', 'chk-multi-001')
        .send({ shippingAddress: 'Bd. Unirii nr. 22, București' });

      expect(checkoutRes.status).toBe(201);
      expect(checkoutRes.body.idempotent).toBe(false);
      expect(checkoutRes.body.orders).toHaveLength(2);

      const orderA = checkoutRes.body.orders.find(
        (o) => o.sellerId === sellerA.user.id
      );
      const orderB = checkoutRes.body.orders.find(
        (o) => o.sellerId === sellerB.user.id
      );

      expect(orderA.status).toBe(ORDER_STATUSES.CREATED);
      expect(orderA.totalCents).toBe(25000); // 2*10000 + 1*5000
      expect(orderA.items).toHaveLength(2);
      expect(orderA.transitions).toHaveLength(1);
      expect(orderA.transitions[0]).toMatchObject({
        fromState: null,
        toState: ORDER_STATUSES.CREATED,
        actorId: customer1.user.id,
        actorRole: USER_ROLES.CUSTOMER,
      });

      expect(orderB.status).toBe(ORDER_STATUSES.CREATED);
      expect(orderB.totalCents).toBe(12000);
      expect(orderB.items).toHaveLength(1);
      expect(orderB.transitions).toHaveLength(1);

      // Verify stock deducted and cart cleared
      expect((await db.Product.findByPk(prodA1.id)).stock).toBe(3);
      expect((await db.Product.findByPk(prodA2.id)).stock).toBe(7);
      expect((await db.Product.findByPk(prodB1.id)).stock).toBe(2);
      expect(
        await db.CartItem.count({ where: { customerId: customer1.user.id } })
      ).toBe(0);

      // Idempotent retry returns 200 with identical orders and does NOT deduct stock again
      const retryRes = await request(app)
        .post('/api/orders/checkout')
        .set('Authorization', customer1.authHeader)
        .set('Idempotency-Key', 'chk-multi-001')
        .send({ shippingAddress: 'Bd. Unirii nr. 22, București' });

      expect(retryRes.status).toBe(200);
      expect(retryRes.body.idempotent).toBe(true);
      expect(retryRes.body.orders.map((o) => o.id)).toEqual(
        checkoutRes.body.orders.map((o) => o.id)
      );
      expect(await db.Order.count()).toBe(2);
      expect((await db.Product.findByPk(prodA1.id)).stock).toBe(3);
      expect((await db.Product.findByPk(prodB1.id)).stock).toBe(2);
    });

    it('rolls back entire checkout transaction (409) when any product has insufficient stock', async () => {
      const prodHealthy = await db.Product.create({
        sellerId: sellerA.user.id,
        categoryId: catElectronics.id,
        title: 'Healthy Stock Item',
        description: 'Plenty in stock',
        priceCents: 10000,
        stock: 10,
      });
      const prodLow = await db.Product.create({
        sellerId: sellerB.user.id,
        categoryId: catBooks.id,
        title: 'Low Stock Item',
        description: 'Only 1 remaining',
        priceCents: 8000,
        stock: 1,
      });

      // Cart requests 2 units of prodHealthy and 2 units of prodLow (stock is 1)
      await db.CartItem.bulkCreate([
        { customerId: customer1.user.id, productId: prodHealthy.id, quantity: 2 },
        { customerId: customer1.user.id, productId: prodLow.id, quantity: 2 },
      ]);

      const res = await request(app)
        .post('/api/orders/checkout')
        .set('Authorization', customer1.authHeader)
        .set('Idempotency-Key', 'chk-rollback-001')
        .send({ shippingAddress: 'Str. Rollback nr. 5, Cluj' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');

      // Full rollback: 0 orders created, prodHealthy stock untouched (10), cart intact
      expect(await db.Order.count()).toBe(0);
      expect((await db.Product.findByPk(prodHealthy.id)).stock).toBe(10);
      expect((await db.Product.findByPk(prodLow.id)).stock).toBe(1);
      expect(
        await db.CartItem.count({ where: { customerId: customer1.user.id } })
      ).toBe(2);
    });

    it('rejects checkout on empty cart with 400 EMPTY_CART', async () => {
      const res = await request(app)
        .post('/api/orders/checkout')
        .set('Authorization', customer1.authHeader)
        .send({ shippingAddress: 'Str. Empty nr. 1, Iași' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('EMPTY_CART');
    });

    it('enforces role-scoped order listing and IDOR protection on GET /api/orders/:id', async () => {
      const prodA = await db.Product.create({
        sellerId: sellerA.user.id,
        categoryId: catElectronics.id,
        title: 'Prod A',
        description: 'Item A',
        priceCents: 10000,
        stock: 10,
      });
      const prodB = await db.Product.create({
        sellerId: sellerB.user.id,
        categoryId: catBooks.id,
        title: 'Prod B',
        description: 'Item B',
        priceCents: 12000,
        stock: 10,
      });

      // Customer 1 orders from Seller A
      await db.CartItem.create({
        customerId: customer1.user.id,
        productId: prodA.id,
        quantity: 1,
      });
      const c1Checkout = await request(app)
        .post('/api/orders/checkout')
        .set('Authorization', customer1.authHeader)
        .send({ shippingAddress: 'Str. Customer 1, București' });
      const orderC1A = c1Checkout.body.orders[0];

      // Customer 2 orders from Seller B
      await db.CartItem.create({
        customerId: customer2.user.id,
        productId: prodB.id,
        quantity: 1,
      });
      const c2Checkout = await request(app)
        .post('/api/orders/checkout')
        .set('Authorization', customer2.authHeader)
        .send({ shippingAddress: 'Str. Customer 2, Brașov' });
      const orderC2B = c2Checkout.body.orders[0];

      // Role-scoped GET /api/orders
      const listC1 = await request(app)
        .get('/api/orders')
        .set('Authorization', customer1.authHeader);
      expect(listC1.status).toBe(200);
      expect(listC1.body.data.map((o) => o.id)).toEqual([orderC1A.id]);

      const listSellerB = await request(app)
        .get('/api/orders?status=CREATED&page=1&limit=10')
        .set('Authorization', sellerB.authHeader);
      expect(listSellerB.status).toBe(200);
      expect(listSellerB.body.data.map((o) => o.id)).toEqual([orderC2B.id]);

      const listAdmin = await request(app)
        .get('/api/orders?page=1&limit=1')
        .set('Authorization', admin.authHeader);
      expect(listAdmin.status).toBe(200);
      expect(listAdmin.body.meta).toEqual({
        total: 2,
        page: 1,
        limit: 1,
        totalPages: 2,
      });

      // IDOR protection on GET /api/orders/:id
      const c1Own = await request(app)
        .get(`/api/orders/${orderC1A.id}`)
        .set('Authorization', customer1.authHeader);
      expect(c1Own.status).toBe(200);
      expect(c1Own.body.order.items).toHaveLength(1);
      expect(c1Own.body.order.transitions).toHaveLength(1);
      expect(c1Own.body.order.externalCallLogs).toEqual([]);
      expect(JSON.stringify(c1Own.body)).not.toContain('passwordHash');

      const sellerAOwn = await request(app)
        .get(`/api/orders/${orderC1A.id}`)
        .set('Authorization', sellerA.authHeader);
      expect(sellerAOwn.status).toBe(200);

      const adminView = await request(app)
        .get(`/api/orders/${orderC1A.id}`)
        .set('Authorization', admin.authHeader);
      expect(adminView.status).toBe(200);

      // Cross-customer IDOR -> 403
      const c2Forbidden = await request(app)
        .get(`/api/orders/${orderC1A.id}`)
        .set('Authorization', customer2.authHeader);
      expect(c2Forbidden.status).toBe(403);
      expect(c2Forbidden.body.error.code).toBe('FORBIDDEN_RESOURCE');

      // Cross-seller IDOR -> 403
      const sellerBForbidden = await request(app)
        .get(`/api/orders/${orderC1A.id}`)
        .set('Authorization', sellerB.authHeader);
      expect(sellerBForbidden.status).toBe(403);
      expect(sellerBForbidden.body.error.code).toBe('FORBIDDEN_RESOURCE');

      // Unknown order -> 404
      const notFound = await request(app)
        .get('/api/orders/999999')
        .set('Authorization', admin.authHeader);
      expect(notFound.status).toBe(404);
      expect(notFound.body.error.code).toBe('ORDER_NOT_FOUND');
    });
  });
});
