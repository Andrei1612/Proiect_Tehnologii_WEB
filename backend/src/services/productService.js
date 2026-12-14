import { Op, fn, col, where as sqlWhere } from 'sequelize';
import { models as defaultModels, USER_ROLES } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { assertOwnership } from '../middleware/rbac.js';

function getProductIncludes(activeModels) {
  return [
    {
      model: activeModels.Category,
      as: 'category',
      attributes: ['id', 'name', 'slug'],
    },
    {
      model: activeModels.User,
      as: 'seller',
      attributes: ['id', 'name', 'email', 'role'],
    },
  ];
}

export async function listProducts(query, activeModels = defaultModels) {
  const {
    search,
    categoryId,
    sellerId,
    minPrice,
    maxPrice,
    inStock,
    includeInactive = false,
    sortBy = 'createdAt',
    sortOrder = 'desc',
    page = 1,
    limit = 20,
  } = query;

  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw AppError.badRequest(
      'minPrice cannot be greater than maxPrice',
      [{ field: 'minPrice', message: 'minPrice must be <= maxPrice' }],
      'VALIDATION_ERROR'
    );
  }

  const andConditions = [];

  if (!includeInactive) {
    andConditions.push({ isActive: true });
  }

  if (categoryId !== undefined) {
    andConditions.push({ categoryId });
  }

  if (sellerId !== undefined) {
    andConditions.push({ sellerId });
  }

  if (minPrice !== undefined) {
    andConditions.push({ priceCents: { [Op.gte]: minPrice } });
  }

  if (maxPrice !== undefined) {
    andConditions.push({ priceCents: { [Op.lte]: maxPrice } });
  }

  if (inStock === true) {
    andConditions.push({ stock: { [Op.gt]: 0 } });
  } else if (inStock === false) {
    andConditions.push({ stock: 0 });
  }

  if (search && search.trim()) {
    const term = `%${search.trim().toLowerCase()}%`;
    andConditions.push({
      [Op.or]: [
        sqlWhere(fn('LOWER', col('Product.title')), { [Op.like]: term }),
        sqlWhere(fn('LOWER', col('Product.description')), { [Op.like]: term }),
      ],
    });
  }

  const whereClause = andConditions.length > 0 ? { [Op.and]: andConditions } : {};
  const direction = sortOrder.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
  const offset = (page - 1) * limit;

  const { rows, count } = await activeModels.Product.findAndCountAll({
    where: whereClause,
    include: getProductIncludes(activeModels),
    order: [
      [sortBy, direction],
      ['id', direction],
    ],
    limit,
    offset,
    distinct: true,
  });

  const totalPages = count === 0 ? 0 : Math.ceil(count / limit);

  return {
    data: rows.map((p) => p.toJSON()),
    meta: {
      total: count,
      page,
      limit,
      totalPages,
    },
  };
}

export async function getProductById(productId, activeModels = defaultModels) {
  const product = await activeModels.Product.findByPk(productId, {
    include: getProductIncludes(activeModels),
  });

  if (!product) {
    throw AppError.notFound(`Product ${productId} not found`, 'PRODUCT_NOT_FOUND');
  }

  return product.toJSON();
}

export async function createProduct(
  payload,
  actor,
  activeModels = defaultModels
) {
  const category = await activeModels.Category.findByPk(payload.categoryId);
  if (!category) {
    throw AppError.notFound(
      `Category ${payload.categoryId} not found`,
      'CATEGORY_NOT_FOUND'
    );
  }

  let sellerId = actor.id;
  if (actor.role === USER_ROLES.ADMIN && payload.sellerId !== undefined) {
    const targetSeller = await activeModels.User.findByPk(payload.sellerId);
    if (!targetSeller) {
      throw AppError.notFound(
        `Seller ${payload.sellerId} not found`,
        'SELLER_NOT_FOUND'
      );
    }
    sellerId = targetSeller.id;
  }

  const created = await activeModels.Product.create({
    sellerId,
    categoryId: payload.categoryId,
    title: payload.title.trim(),
    description: payload.description.trim(),
    priceCents: payload.priceCents,
    stock: payload.stock,
    isActive: payload.isActive ?? true,
  });

  return getProductById(created.id, activeModels);
}

export async function updateProduct(
  productId,
  payload,
  actor,
  activeModels = defaultModels
) {
  const product = await activeModels.Product.findByPk(productId);
  if (!product) {
    throw AppError.notFound(`Product ${productId} not found`, 'PRODUCT_NOT_FOUND');
  }

  assertOwnership(actor, product.sellerId, {
    allowAdmin: true,
    message: 'You can only update your own products',
  });

  if (payload.categoryId !== undefined) {
    const category = await activeModels.Category.findByPk(payload.categoryId);
    if (!category) {
      throw AppError.notFound(
        `Category ${payload.categoryId} not found`,
        'CATEGORY_NOT_FOUND'
      );
    }
  }

  const updates = {};
  if (payload.categoryId !== undefined) updates.categoryId = payload.categoryId;
  if (payload.title !== undefined) updates.title = payload.title.trim();
  if (payload.description !== undefined) updates.description = payload.description.trim();
  if (payload.priceCents !== undefined) updates.priceCents = payload.priceCents;
  if (payload.stock !== undefined) updates.stock = payload.stock;
  if (payload.isActive !== undefined) updates.isActive = payload.isActive;

  await product.update(updates);
  return getProductById(product.id, activeModels);
}

export async function deleteProduct(
  productId,
  actor,
  activeModels = defaultModels
) {
  const product = await activeModels.Product.findByPk(productId);
  if (!product) {
    throw AppError.notFound(`Product ${productId} not found`, 'PRODUCT_NOT_FOUND');
  }

  assertOwnership(actor, product.sellerId, {
    allowAdmin: true,
    message: 'You can only delete your own products',
  });

  const orderItemCount = await activeModels.OrderItem.count({
    where: { productId: product.id },
  });

  if (orderItemCount > 0) {
    await activeModels.sequelize.transaction(async (transaction) => {
      await product.update({ isActive: false }, { transaction });
      await activeModels.CartItem.destroy({
        where: { productId: product.id },
        transaction,
      });
    });

    const updated = await getProductById(product.id, activeModels);
    return {
      deleted: true,
      softDeleted: true,
      product: updated,
    };
  }

  await product.destroy();
  return {
    deleted: true,
    softDeleted: false,
    id: product.id,
  };
}
