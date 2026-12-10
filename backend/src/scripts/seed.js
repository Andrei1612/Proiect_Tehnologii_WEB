import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import {
  models as defaultModels,
  initDatabase,
  USER_ROLES,
  ORDER_STATUSES,
  EXTERNAL_SYNC_STATUSES,
  ACTOR_ROLES,
  CALLBACK_OUTCOMES,
  EXTERNAL_ERROR_TYPES,
} from '../models/index.js';

const BCRYPT_COST = 10;
const SEED_NUMBER = 42;

function createPrng(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

const CATEGORIES_DATA = [
  {
    name: 'Electronice',
    slug: 'electronice',
    description: 'Telefoane, tablete, căști, boxe și gadgeturi smart.',
    items: ['Căști Wireless', 'Boxă Bluetooth', 'Ceas Smart', 'Baterie Externă', 'Cameră Web 4K', 'Încărcător GaN'],
  },
  {
    name: 'Laptopuri & IT',
    slug: 'laptopuri-it',
    description: 'Laptopuri, monitoare, periferice și componente PC.',
    items: ['Laptop Ultrabook', 'Monitor IPS 27"', 'Tastatură Mecanică', 'Mouse Ergonomic', 'SSD NVMe 1TB', 'Dock USB-C'],
  },
  {
    name: 'Electrocasnice',
    slug: 'electrocasnice',
    description: 'Aparate de bucătărie și îngrijire a locuinței.',
    items: ['Espressor Automat', 'Friteuză cu Aer Cald', 'Aspirator Vertical', 'Blender Profesional', 'Purificator Aer', 'Fierbător Inox'],
  },
  {
    name: 'Casă & Grădină',
    slug: 'casa-gradina',
    description: 'Decor, iluminat LED, organizare și unelte de grădină.',
    items: ['Lampă Birou LED', 'Set Lenjerie Bumbac', 'Organizator Modular', 'Trusă Unelte 48 piese', 'Ghiveci Ceramic', 'Termostat Smart'],
  },
  {
    name: 'Sport & Outdoor',
    slug: 'sport-outdoor',
    description: 'Echipament fitness, drumeții, ciclism și camping.',
    items: ['Rucsac Drumeție 35L', 'Saltea Yoga Premium', 'Gantere Reglabile', 'Bidon Termos Inox', 'Lanternă Frontală', 'Cort 2 Persoane'],
  },
  {
    name: 'Cărți & Papetărie',
    slug: 'carti-papetarie',
    description: 'Literatură tehnică, agende și instrumente de scris.',
    items: ['Ghid Arhitectură Software', 'Agendă Copertă Piele', 'Set Markere Fineliner', 'Manual Sisteme Distribuite', 'Stilou Clasic', 'Suport Birou Cărți'],
  },
  {
    name: 'Modă & Accesorii',
    slug: 'moda-accesorii',
    description: 'Genți, rucsacuri urbane, ochelari și accesorii zilnice.',
    items: ['Rucsac Laptop Urban', 'Portofel Piele RFID', 'Ochelari Soare Polarizați', 'Curea Piele Naturală', 'Șapcă Sport Bumbac', 'Geantă Voiaj Cabină'],
  },
  {
    name: 'Gaming & Console',
    slug: 'gaming-console',
    description: 'Accesorii gaming, controllere și scaune ergonomice.',
    items: ['Controller Wireless', 'Căști Gaming 7.1', 'Mousepad XL RGB', 'Microfon Streaming USB', 'Suport Căști Aluminiu', 'Volan Simulator'],
  },
  {
    name: 'Sănătate & Îngrijire',
    slug: 'sanatate-ingrijire',
    description: 'Dispozitive monitorizare sănătate și îngrijire personală.',
    items: ['Periuță Sonică', 'Cântar Inteligent', 'Tensiometru Digital', 'Umidificator Ultrasonic', 'Aparat Masaj Cervical', 'Termometru Infraroșu'],
  },
  {
    name: 'Auto & Moto',
    slug: 'auto-moto',
    description: 'Accesorii auto, camere bord și întreținere vehicul.',
    items: ['Cameră Auto Dashcam', 'Compresor Auto Digital', 'Suport Telefon Magnetic', 'Redresor Baterie 12V', 'Kit Curățare Tapițerie', 'Aspirator Auto Compact'],
  },
];

const BRANDS = [
  'NordTech',
  'ApexGear',
  'VeloCraft',
  'Lumina',
  'KronoLab',
  'TerraLine',
  'PulsePro',
  'Vortex',
  'Boreal',
  'Zenith',
];

const VARIANTS = ['Lite', 'Pro', 'Plus', 'Max', 'Edition', 'Eco', 'Compact', 'Studio'];

const SELLER_NAMES = [
  'TechHub România',
  'ElectroPlus Store',
  'CasaModernă Shop',
  'OutdoorPro Gear',
  'Librăria Digitală',
  'UrbanStyle Boutique',
  'GameZone Express',
  'VitalCare Market',
  'AutoExpert Parts',
  'NordicGoods Direct',
];

const CUSTOMER_NAMES = [
  'Andrei Popescu',
  'Maria Ionescu',
  'Alexandru Georgescu',
  'Elena Dumitrescu',
  'Cristian Stan',
  'Ioana Stoica',
  'Mihai Matei',
  'Ana Ciobanu',
  'Radu Marin',
  'Daria Rusu',
  'Vlad Gheorghe',
  'Teodora Florea',
  'Ștefan Barbu',
  'Bianca Diaconu',
  'Daniel Mocanu',
  'Raluca Ene',
  'Gabriel Tudor',
  'Sofia Neagu',
  'Florin Preda',
  'Laura Munteanu',
];

const CITIES = [
  'București, Sector 1',
  'București, Sector 3',
  'Cluj-Napoca',
  'Timișoara',
  'Iași',
  'Brașov',
  'Constanța',
  'Sibiu',
  'Oradea',
  'Craiova',
];

const STREETS = [
  'Str. Victoriei',
  'Bd. Unirii',
  'Str. Republicii',
  'Calea Dorobanților',
  'Str. Mihai Eminescu',
  'Bd. Revoluției',
  'Str. Avram Iancu',
  'Str. Ștefan cel Mare',
];

export async function seedDatabase(targetModels = defaultModels, { silent = false } = {}) {
  const {
    sequelize,
    User,
    Category,
    Product,
    Order,
    OrderItem,
    OrderStateTransition,
    ExternalCallbackLog,
    ExternalCallLog,
  } = targetModels;

  const rng = createPrng(SEED_NUMBER);

  await initDatabase(sequelize, { force: true });

  // Hash each demo role password once with bcrypt cost >= 10
  const [adminPasswordHash, sellerPasswordHash, customerPasswordHash] =
    await Promise.all([
      bcrypt.hash('Admin123!', BCRYPT_COST),
      bcrypt.hash('Seller123!', BCRYPT_COST),
      bcrypt.hash('Customer123!', BCRYPT_COST),
    ]);

  // 1. Categories (10)
  const categories = await Category.bulkCreate(
    CATEGORIES_DATA.map(({ name, slug, description }) => ({
      name,
      slug,
      description,
    })),
    { returning: true }
  );

  // 2. Users (1 Admin + 10 Sellers + 20 Customers = 31)
  const userPayloads = [
    {
      email: 'admin@marketplace.local',
      passwordHash: adminPasswordHash,
      name: 'Admin Marketplace',
      role: USER_ROLES.ADMIN,
    },
    ...SELLER_NAMES.map((name, idx) => ({
      email: `seller${idx + 1}@marketplace.local`,
      passwordHash: sellerPasswordHash,
      name,
      role: USER_ROLES.SELLER,
    })),
    ...CUSTOMER_NAMES.map((name, idx) => ({
      email: `customer${idx + 1}@marketplace.local`,
      passwordHash: customerPasswordHash,
      name,
      role: USER_ROLES.CUSTOMER,
    })),
  ];

  const createdUsers = await User.bulkCreate(userPayloads, { returning: true });
  const admin = createdUsers.find((u) => u.role === USER_ROLES.ADMIN);
  const sellers = createdUsers.filter((u) => u.role === USER_ROLES.SELLER);
  const customers = createdUsers.filter((u) => u.role === USER_ROLES.CUSTOMER);

  // 3. Products (520 total: 505 active >= 500 active minimum, 15 inactive)
  const TOTAL_PRODUCTS = 520;
  const productPayloads = [];
  for (let i = 0; i < TOTAL_PRODUCTS; i++) {
    const categoryIdx = i % categories.length;
    const category = categories[categoryIdx];
    const catMeta = CATEGORIES_DATA[categoryIdx];
    const seller = sellers[(i + Math.floor(i / categories.length)) % sellers.length];

    const baseItem = catMeta.items[i % catMeta.items.length];
    const brand = BRANDS[randInt(rng, 0, BRANDS.length - 1)];
    const variant = VARIANTS[randInt(rng, 0, VARIANTS.length - 1)];
    const skuNum = String(i + 1).padStart(4, '0');

    // Keep first 505 active (ensuring >= 500 active products) and last 15 inactive
    const isActive = i < 505;
    // Roughly 5% out-of-stock among active products so inStock filter is testable
    const isOutOfStock = isActive && i % 23 === 0 && i > 0;
    const stock = isOutOfStock ? 0 : randInt(rng, 8, 120);
    const priceCents = randInt(rng, 19, 2499) * 100 + pick(rng, [0, 50, 90, 99]);

    productPayloads.push({
      sellerId: seller.id,
      categoryId: category.id,
      title: `${baseItem} ${brand} ${variant} #${skuNum}`,
      description: `${baseItem} din categoria ${category.name}, model ${brand} ${variant} (SKU-${skuNum}). Produs livrat de ${seller.name}, cu garanție standard 24 luni.`,
      priceCents,
      stock,
      isActive,
    });
  }

  const products = await Product.bulkCreate(productPayloads, { returning: true });

  // Index active products by seller for realistic seller-scoped order creation
  const productsBySeller = new Map();
  for (const product of products) {
    if (!product.isActive) continue;
    if (!productsBySeller.has(product.sellerId)) {
      productsBySeller.set(product.sellerId, []);
    }
    productsBySeller.get(product.sellerId).push(product);
  }

  // 4. Orders (120 total across all 6 states, with OrderItems & valid OrderStateTransitions)
  const orderPlan = [
    ...Array(25).fill(ORDER_STATUSES.CREATED),
    ...Array(20).fill(ORDER_STATUSES.CONFIRMED),
    ...Array(20).fill(ORDER_STATUSES.PACKED),
    ...Array(20).fill(ORDER_STATUSES.SHIPPED),
    ...Array(20).fill(ORDER_STATUSES.DELIVERED),
    ...Array(15).fill(ORDER_STATUSES.CANCELLED),
  ];

  const baseTimestampMs = Date.UTC(2026, 9, 1, 8, 0, 0); // 2026-10-01T08:00:00Z
  const orderPayloads = [];
  const pendingOrderDetails = [];

  for (let i = 0; i < orderPlan.length; i++) {
    const targetStatus = orderPlan[i];
    const customer = customers[i % customers.length];
    const seller = sellers[i % sellers.length];
    const sellerProducts = productsBySeller.get(seller.id);

    const itemCount = randInt(rng, 1, 3);
    const chosenProducts = [];
    const usedIds = new Set();
    while (chosenProducts.length < itemCount) {
      const candidate = pick(rng, sellerProducts);
      if (!usedIds.has(candidate.id)) {
        usedIds.add(candidate.id);
        chosenProducts.push(candidate);
      }
    }

    const items = chosenProducts.map((p) => {
      const quantity = randInt(rng, 1, 3);
      return {
        productId: p.id,
        productTitleSnapshot: p.title,
        unitPriceCents: p.priceCents,
        quantity,
      };
    });

    const totalCents = items.reduce(
      (sum, item) => sum + item.unitPriceCents * item.quantity,
      0
    );

    const isDispatched =
      targetStatus === ORDER_STATUSES.SHIPPED ||
      targetStatus === ORDER_STATUSES.DELIVERED;
    const isCancelled = targetStatus === ORDER_STATUSES.CANCELLED;
    const externalShipmentId = isDispatched
      ? `shp-seed-${String(i + 1).padStart(4, '0')}`
      : null;

    const orderCreatedAt = new Date(baseTimestampMs + i * 3600 * 1000);
    const shippingAddress = `${pick(rng, STREETS)} nr. ${randInt(rng, 1, 180)}, ${pick(rng, CITIES)}`;

    orderPayloads.push({
      customerId: customer.id,
      sellerId: seller.id,
      status: targetStatus,
      totalCents,
      shippingAddress,
      idempotencyKey: `seed-order-${String(i + 1).padStart(4, '0')}`,
      externalShipmentId,
      externalSyncStatus: isDispatched
        ? EXTERNAL_SYNC_STATUSES.DISPATCHED
        : EXTERNAL_SYNC_STATUSES.NOT_SENT,
      externalAttempts: isDispatched ? 1 : 0,
      lastExternalError: null,
      stockRestored: isCancelled,
      createdAt: orderCreatedAt,
      updatedAt: orderCreatedAt,
    });

    pendingOrderDetails.push({
      index: i,
      targetStatus,
      customer,
      seller,
      items,
      externalShipmentId,
      orderCreatedAt,
    });
  }

  const createdOrders = await Order.bulkCreate(orderPayloads, { returning: true });

  const orderItemPayloads = [];
  const transitionPayloads = [];
  const callLogPayloads = [];
  const callbackLogPayloads = [];

  for (let i = 0; i < createdOrders.length; i++) {
    const order = createdOrders[i];
    const detail = pendingOrderDetails[i];
    const t0 = detail.orderCreatedAt.getTime();

    for (const item of detail.items) {
      orderItemPayloads.push({
        orderId: order.id,
        ...item,
      });
    }

    // Build valid STA transition history
    const pushTransition = (fromState, toState, actorId, actorRole, reason, offsetMinutes) => {
      transitionPayloads.push({
        orderId: order.id,
        fromState,
        toState,
        actorId,
        actorRole,
        reason,
        requestKey: `seed-tr-${order.id}-${toState.toLowerCase()}`,
        createdAt: new Date(t0 + offsetMinutes * 60 * 1000),
      });
    };

    pushTransition(
      null,
      ORDER_STATUSES.CREATED,
      detail.customer.id,
      ACTOR_ROLES.CUSTOMER,
      'Order placed via checkout',
      0
    );

    if (detail.targetStatus === ORDER_STATUSES.CANCELLED) {
      if (i % 2 === 0) {
        pushTransition(
          ORDER_STATUSES.CREATED,
          ORDER_STATUSES.CANCELLED,
          detail.customer.id,
          ACTOR_ROLES.CUSTOMER,
          'Cancelled by customer before confirmation',
          20
        );
      } else {
        pushTransition(
          ORDER_STATUSES.CREATED,
          ORDER_STATUSES.CONFIRMED,
          detail.seller.id,
          ACTOR_ROLES.SELLER,
          'Order confirmed by seller',
          15
        );
        pushTransition(
          ORDER_STATUSES.CONFIRMED,
          ORDER_STATUSES.CANCELLED,
          detail.seller.id,
          ACTOR_ROLES.SELLER,
          'Cancelled after confirmation; stock restored',
          45
        );
      }
      continue;
    }

    if (
      detail.targetStatus === ORDER_STATUSES.CONFIRMED ||
      detail.targetStatus === ORDER_STATUSES.PACKED ||
      detail.targetStatus === ORDER_STATUSES.SHIPPED ||
      detail.targetStatus === ORDER_STATUSES.DELIVERED
    ) {
      pushTransition(
        ORDER_STATUSES.CREATED,
        ORDER_STATUSES.CONFIRMED,
        detail.seller.id,
        ACTOR_ROLES.SELLER,
        'Order confirmed by seller',
        15
      );
    }

    if (
      detail.targetStatus === ORDER_STATUSES.PACKED ||
      detail.targetStatus === ORDER_STATUSES.SHIPPED ||
      detail.targetStatus === ORDER_STATUSES.DELIVERED
    ) {
      pushTransition(
        ORDER_STATUSES.CONFIRMED,
        ORDER_STATUSES.PACKED,
        detail.seller.id,
        ACTOR_ROLES.SELLER,
        'Order packed and ready for courier',
        45
      );
    }

    if (
      detail.targetStatus === ORDER_STATUSES.SHIPPED ||
      detail.targetStatus === ORDER_STATUSES.DELIVERED
    ) {
      const dispatchTime = new Date(t0 + 75 * 60 * 1000);
      callLogPayloads.push({
        orderId: order.id,
        idempotencyKey: `order-dispatch-${order.id}`,
        attemptNumber: 1,
        httpStatus: 201,
        errorType: EXTERNAL_ERROR_TYPES.NONE,
        latencyMs: randInt(rng, 25, 110),
        createdAt: dispatchTime,
      });

      const dispatchedEventId = `evt-seed-${order.id}-dispatched`;
      callbackLogPayloads.push({
        eventId: dispatchedEventId,
        orderId: order.id,
        eventType: 'SHIPMENT_DISPATCHED',
        payloadJson: JSON.stringify({
          eventId: dispatchedEventId,
          orderId: order.id,
          shipmentId: detail.externalShipmentId,
          eventType: 'SHIPMENT_DISPATCHED',
        }),
        outcome: CALLBACK_OUTCOMES.APPLIED,
        processedAt: new Date(t0 + 90 * 60 * 1000),
      });

      pushTransition(
        ORDER_STATUSES.PACKED,
        ORDER_STATUSES.SHIPPED,
        null,
        ACTOR_ROLES.EXTERNAL_SYSTEM,
        'Shipment picked up by external courier',
        90
      );
    }

    if (detail.targetStatus === ORDER_STATUSES.DELIVERED) {
      const deliveredEventId = `evt-seed-${order.id}-delivered`;
      callbackLogPayloads.push({
        eventId: deliveredEventId,
        orderId: order.id,
        eventType: 'SHIPMENT_DELIVERED',
        payloadJson: JSON.stringify({
          eventId: deliveredEventId,
          orderId: order.id,
          shipmentId: detail.externalShipmentId,
          eventType: 'SHIPMENT_DELIVERED',
        }),
        outcome: CALLBACK_OUTCOMES.APPLIED,
        processedAt: new Date(t0 + 240 * 60 * 1000),
      });

      pushTransition(
        ORDER_STATUSES.SHIPPED,
        ORDER_STATUSES.DELIVERED,
        null,
        ACTOR_ROLES.EXTERNAL_SYSTEM,
        'Shipment delivered to customer',
        240
      );
    }
  }

  await OrderItem.bulkCreate(orderItemPayloads);
  await OrderStateTransition.bulkCreate(transitionPayloads);
  await ExternalCallLog.bulkCreate(callLogPayloads);
  await ExternalCallbackLog.bulkCreate(callbackLogPayloads);

  const summary = {
    categories: categories.length,
    users: createdUsers.length,
    admins: admin ? 1 : 0,
    sellers: sellers.length,
    customers: customers.length,
    products: products.length,
    activeProducts: products.filter((p) => p.isActive).length,
    orders: createdOrders.length,
    orderItems: orderItemPayloads.length,
    transitions: transitionPayloads.length,
    externalCallLogs: callLogPayloads.length,
    externalCallbackLogs: callbackLogPayloads.length,
  };

  if (!silent) {
    console.log('[seed] Database seeded deterministically (seed=42):');
    console.table(summary);
    console.log('[seed] Demo credentials:');
    console.log('  ADMIN:    admin@marketplace.local     / Admin123!');
    console.log('  SELLER:   seller1@marketplace.local   / Seller123! (seller1..seller10)');
    console.log('  CUSTOMER: customer1@marketplace.local / Customer123! (customer1..customer20)');
  }

  return summary;
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  seedDatabase()
    .then(async () => {
      await defaultModels.sequelize.close();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[seed] Failed to seed database:', err);
      await defaultModels.sequelize.close().catch(() => {});
      process.exit(1);
    });
}
