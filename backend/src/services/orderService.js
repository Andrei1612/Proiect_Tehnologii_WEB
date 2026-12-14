import { Op } from 'sequelize';
import {
  models as defaultModels,
  USER_ROLES,
  ORDER_STATUSES,
  ACTOR_ROLES,
} from '../models/index.js';
import { AppError } from '../utils/AppError.js';

function getOrderListIncludes(activeModels) {
  return [
    {
      model: activeModels.OrderItem,
      as: 'items',
    },
    {
      model: activeModels.User,
      as: 'seller',
      attributes: ['id', 'name', 'email'],
    },
    {
      model: activeModels.User,
      as: 'customer',
      attributes: ['id', 'name', 'email'],
    },
  ];
}

function getOrderDetailIncludes(activeModels) {
  return [
    ...getOrderListIncludes(activeModels),
    {
      model: activeModels.OrderStateTransition,
      as: 'transitions',
      separate: true,
      order: [['id', 'ASC']],
    },
    {
      model: activeModels.ExternalCallLog,
      as: 'externalCallLogs',
      separate: true,
      order: [
        ['attemptNumber', 'ASC'],
        ['id', 'ASC'],
      ],
    },
  ];
}

async function findExistingCheckoutOrders(customerId, clientKey, activeModels) {
  const prefix = `${clientKey}:seller:`;
  const candidates = await activeModels.Order.findAll({
    where: {
      customerId,
      idempotencyKey: {
        [Op.startsWith]: prefix,
      },
    },
    include: getOrderDetailIncludes(activeModels),
    order: [['id', 'ASC']],
  });

  // Guard against SQL LIKE wildcards (% or _) in clientKey
  return candidates
    .filter((order) => order.idempotencyKey?.startsWith(prefix))
    .map((order) => order.toJSON());
}

export async function checkoutCart(
  { customer, shippingAddress, idempotencyKey },
  activeModels = defaultModels
) {
  const clientKey =
    typeof idempotencyKey === 'string' && idempotencyKey.trim()
      ? idempotencyKey.trim()
      : null;

  if (clientKey && clientKey.length > 128) {
    throw AppError.badRequest(
      'Idempotency-Key header must be at most 128 characters',
      [{ field: 'Idempotency-Key', message: 'Max length is 128 characters' }],
      'VALIDATION_ERROR'
    );
  }

  if (clientKey) {
    const existingOrders = await findExistingCheckoutOrders(
      customer.id,
      clientKey,
      activeModels
    );
    if (existingOrders.length > 0) {
      return {
        orders: existingOrders,
        idempotent: true,
      };
    }
  }

  let createdOrderIds;
  try {
    createdOrderIds = await activeModels.sequelize.transaction(
      async (transaction) => {
        const cartItems = await activeModels.CartItem.findAll({
          where: { customerId: customer.id },
          order: [['productId', 'ASC']],
          transaction,
        });

        if (cartItems.length === 0) {
          throw AppError.badRequest(
            'Cannot place order with an empty cart',
            [],
            'EMPTY_CART'
          );
        }

        const productIds = cartItems.map((item) => item.productId);
        const products = await activeModels.Product.findAll({
          where: { id: productIds },
          transaction,
        });

        const productMap = new Map(products.map((p) => [p.id, p]));

        // Validate availability and perform atomic conditional stock deduction
        for (const cartItem of cartItems) {
          const product = productMap.get(cartItem.productId);
          if (!product || !product.isActive) {
            throw AppError.conflict(
              `Product #${cartItem.productId} is no longer available`,
              'PRODUCT_UNAVAILABLE',
              [{ productId: cartItem.productId }]
            );
          }

          const qty = Number(cartItem.quantity);
          const [affectedRows] = await activeModels.Product.update(
            {
              stock: activeModels.sequelize.literal(`stock - ${qty}`),
            },
            {
              where: {
                id: product.id,
                isActive: true,
                stock: { [Op.gte]: qty },
              },
              transaction,
            }
          );

          if (affectedRows === 0) {
            throw AppError.conflict(
              `Insufficient stock for "${product.title}"`,
              'INSUFFICIENT_STOCK',
              [
                {
                  productId: product.id,
                  productTitle: product.title,
                  availableStock: product.stock,
                  requestedQuantity: qty,
                },
              ]
            );
          }
        }

        // Group items deterministically per sellerId
        const sellerGroups = new Map();
        for (const cartItem of cartItems) {
          const product = productMap.get(cartItem.productId);
          if (!sellerGroups.has(product.sellerId)) {
            sellerGroups.set(product.sellerId, []);
          }
          sellerGroups.get(product.sellerId).push({ cartItem, product });
        }

        const sortedSellerIds = [...sellerGroups.keys()].sort((a, b) => a - b);
        const orderIds = [];

        for (const sellerId of sortedSellerIds) {
          const groupItems = sellerGroups.get(sellerId);
          const totalCents = groupItems.reduce(
            (sum, { cartItem, product }) =>
              sum + product.priceCents * cartItem.quantity,
            0
          );

          const order = await activeModels.Order.create(
            {
              customerId: customer.id,
              sellerId,
              status: ORDER_STATUSES.CREATED,
              totalCents,
              shippingAddress: shippingAddress.trim(),
              idempotencyKey: clientKey
                ? `${clientKey}:seller:${sellerId}`
                : null,
            },
            { transaction }
          );

          await activeModels.OrderItem.bulkCreate(
            groupItems.map(({ cartItem, product }) => ({
              orderId: order.id,
              productId: product.id,
              productTitleSnapshot: product.title,
              unitPriceCents: product.priceCents,
              quantity: cartItem.quantity,
            })),
            { transaction }
          );

          await activeModels.OrderStateTransition.create(
            {
              orderId: order.id,
              fromState: null,
              toState: ORDER_STATUSES.CREATED,
              actorId: customer.id,
              actorRole: ACTOR_ROLES.CUSTOMER,
              reason: 'Order placed via checkout',
              requestKey: clientKey,
            },
            { transaction }
          );

          orderIds.push(order.id);
        }

        // Clear customer's cart atomically within the same transaction
        await activeModels.CartItem.destroy({
          where: { customerId: customer.id },
          transaction,
        });

        return orderIds;
      }
    );
  } catch (err) {
    if (clientKey && err?.name === 'SequelizeUniqueConstraintError') {
      const existingOrders = await findExistingCheckoutOrders(
        customer.id,
        clientKey,
        activeModels
      );
      if (existingOrders.length > 0) {
        return {
          orders: existingOrders,
          idempotent: true,
        };
      }
      throw AppError.conflict(
        'Idempotency-Key was already used by another checkout request',
        'IDEMPOTENCY_KEY_CONFLICT'
      );
    }
    throw err;
  }

  const orders = await activeModels.Order.findAll({
    where: { id: createdOrderIds },
    include: getOrderDetailIncludes(activeModels),
    order: [['id', 'ASC']],
  });

  return {
    orders: orders.map((o) => o.toJSON()),
    idempotent: false,
  };
}

export async function listOrders(query, actor, activeModels = defaultModels) {
  const { status, page = 1, limit = 20 } = query;
  const whereClause = {};

  if (actor.role === USER_ROLES.CUSTOMER) {
    whereClause.customerId = actor.id;
  } else if (actor.role === USER_ROLES.SELLER) {
    whereClause.sellerId = actor.id;
  }

  if (status) {
    whereClause.status = status;
  }

  const offset = (page - 1) * limit;

  const { rows, count } = await activeModels.Order.findAndCountAll({
    where: whereClause,
    include: getOrderListIncludes(activeModels),
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit,
    offset,
    distinct: true,
  });

  const totalPages = count === 0 ? 0 : Math.ceil(count / limit);

  return {
    data: rows.map((o) => o.toJSON()),
    meta: {
      total: count,
      page,
      limit,
      totalPages,
    },
  };
}

export async function getOrderById(orderId, actor, activeModels = defaultModels) {
  const order = await activeModels.Order.findByPk(orderId, {
    include: getOrderDetailIncludes(activeModels),
  });

  if (!order) {
    throw AppError.notFound(`Order ${orderId} not found`, 'ORDER_NOT_FOUND');
  }

  const isAdmin = actor.role === USER_ROLES.ADMIN;
  const isOwnerCustomer =
    actor.role === USER_ROLES.CUSTOMER && order.customerId === actor.id;
  const isOwnerSeller =
    actor.role === USER_ROLES.SELLER && order.sellerId === actor.id;

  if (!isAdmin && !isOwnerCustomer && !isOwnerSeller) {
    throw AppError.forbidden(
      'You do not have permission to view this order',
      'FORBIDDEN_RESOURCE'
    );
  }

  return order.toJSON();
}
