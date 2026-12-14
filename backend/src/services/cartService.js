import { models as defaultModels } from '../models/index.js';
import { AppError } from '../utils/AppError.js';

function getCartIncludes(activeModels) {
  return [
    {
      model: activeModels.Product,
      as: 'product',
      include: [
        {
          model: activeModels.Category,
          as: 'category',
          attributes: ['id', 'name', 'slug'],
        },
        {
          model: activeModels.User,
          as: 'seller',
          attributes: ['id', 'name', 'email'],
        },
      ],
    },
  ];
}

export async function getCart(customerId, activeModels = defaultModels) {
  const rows = await activeModels.CartItem.findAll({
    where: { customerId },
    include: getCartIncludes(activeModels),
    order: [['id', 'ASC']],
  });

  let subtotalCents = 0;
  let totalQuantity = 0;

  const items = rows.map((row) => {
    const json = row.toJSON();
    const unitPriceCents = json.product?.priceCents || 0;
    const lineTotalCents = unitPriceCents * json.quantity;
    subtotalCents += lineTotalCents;
    totalQuantity += json.quantity;
    return {
      ...json,
      lineTotalCents,
    };
  });

  return {
    items,
    summary: {
      itemCount: items.length,
      totalQuantity,
      subtotalCents,
    },
  };
}

export async function addCartItem(
  customerId,
  { productId, quantity },
  activeModels = defaultModels
) {
  const product = await activeModels.Product.findByPk(productId);
  if (!product || !product.isActive) {
    throw AppError.notFound(
      `Active product ${productId} not found`,
      'PRODUCT_NOT_FOUND'
    );
  }

  const existing = await activeModels.CartItem.findOne({
    where: { customerId, productId },
  });

  const targetQuantity = existing ? existing.quantity + quantity : quantity;
  if (targetQuantity > product.stock) {
    throw AppError.conflict(
      `Insufficient stock for "${product.title}". Available: ${product.stock}, requested: ${targetQuantity}`,
      'INSUFFICIENT_STOCK',
      [
        {
          productId: product.id,
          availableStock: product.stock,
          requestedQuantity: targetQuantity,
        },
      ]
    );
  }

  let created = false;
  let record;
  if (existing) {
    record = await existing.update({ quantity: targetQuantity });
  } else {
    record = await activeModels.CartItem.create({
      customerId,
      productId,
      quantity: targetQuantity,
    });
    created = true;
  }

  const item = await activeModels.CartItem.findByPk(record.id, {
    include: getCartIncludes(activeModels),
  });
  const cart = await getCart(customerId, activeModels);

  return {
    created,
    item: item.toJSON(),
    cart,
  };
}

export async function updateCartItemQuantity(
  customerId,
  productId,
  { quantity },
  activeModels = defaultModels
) {
  const existing = await activeModels.CartItem.findOne({
    where: { customerId, productId },
  });

  if (!existing) {
    throw AppError.notFound(
      `Product ${productId} is not in your cart`,
      'CART_ITEM_NOT_FOUND'
    );
  }

  const product = await activeModels.Product.findByPk(productId);
  if (!product || !product.isActive) {
    throw AppError.conflict(
      'This product is no longer available',
      'PRODUCT_UNAVAILABLE'
    );
  }

  if (quantity > product.stock) {
    throw AppError.conflict(
      `Insufficient stock for "${product.title}". Available: ${product.stock}, requested: ${quantity}`,
      'INSUFFICIENT_STOCK',
      [
        {
          productId: product.id,
          availableStock: product.stock,
          requestedQuantity: quantity,
        },
      ]
    );
  }

  await existing.update({ quantity });
  const item = await activeModels.CartItem.findByPk(existing.id, {
    include: getCartIncludes(activeModels),
  });
  const cart = await getCart(customerId, activeModels);

  return {
    item: item.toJSON(),
    cart,
  };
}

export async function removeCartItem(
  customerId,
  productId,
  activeModels = defaultModels
) {
  const deletedCount = await activeModels.CartItem.destroy({
    where: { customerId, productId },
  });

  if (deletedCount === 0) {
    throw AppError.notFound(
      `Product ${productId} is not in your cart`,
      'CART_ITEM_NOT_FOUND'
    );
  }

  const cart = await getCart(customerId, activeModels);
  return {
    deleted: true,
    productId,
    cart,
  };
}

export async function clearCart(customerId, activeModels = defaultModels) {
  const removedCount = await activeModels.CartItem.destroy({
    where: { customerId },
  });

  return {
    cleared: true,
    removedCount,
    cart: {
      items: [],
      summary: {
        itemCount: 0,
        totalQuantity: 0,
        subtotalCents: 0,
      },
    },
  };
}
