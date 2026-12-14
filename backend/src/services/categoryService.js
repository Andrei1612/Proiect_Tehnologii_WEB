import { Op } from 'sequelize';
import { models as defaultModels } from '../models/index.js';
import { AppError } from '../utils/AppError.js';

export function slugify(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function listCategories(activeModels = defaultModels) {
  const categories = await activeModels.Category.findAll({
    order: [['name', 'ASC']],
  });
  return categories.map((c) => c.toJSON());
}

export async function createCategory(
  { name, slug, description = null },
  activeModels = defaultModels
) {
  const normalizedName = name.trim();
  const normalizedSlug = slug ? slugify(slug) : slugify(normalizedName);

  if (!normalizedSlug) {
    throw AppError.badRequest(
      'Unable to derive a valid slug from category name',
      [{ field: 'slug', message: 'Slug must contain alphanumeric characters' }],
      'VALIDATION_ERROR'
    );
  }

  const existing = await activeModels.Category.findOne({
    where: {
      [Op.or]: [{ name: normalizedName }, { slug: normalizedSlug }],
    },
  });

  if (existing) {
    throw AppError.conflict(
      'A category with the same name or slug already exists',
      'CATEGORY_ALREADY_EXISTS'
    );
  }

  const category = await activeModels.Category.create({
    name: normalizedName,
    slug: normalizedSlug,
    description: description ? description.trim() : null,
  });

  return category.toJSON();
}
