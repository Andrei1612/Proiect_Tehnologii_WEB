import { Router } from 'express';
import { z } from 'zod';
import { USER_ROLES } from '../models/constants.js';
import { authenticate } from '../middleware/auth.js';
import { authorizeRoles } from '../middleware/rbac.js';
import {
  validateBody,
  validateQuery,
  validateParams,
} from '../middleware/validate.js';
import {
  getProducts,
  getProduct,
  postProduct,
  patchProduct,
  removeProduct,
} from '../controllers/productController.js';

const listProductsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  sellerId: z.coerce.number().int().positive().optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  inStock: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => (val === undefined ? undefined : val === 'true')),
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
  sortBy: z.enum(['priceCents', 'createdAt', 'title']).optional().default('createdAt'),
  sortOrder: z
    .string()
    .optional()
    .default('desc')
    .transform((v) => v.toLowerCase())
    .pipe(z.enum(['asc', 'desc'])),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const productIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

const createProductSchema = z.object({
  categoryId: z.coerce.number().int().positive(),
  title: z
    .string({ required_error: 'Title is required' })
    .trim()
    .min(2, 'Title must be at least 2 characters')
    .max(200, 'Title must be at most 200 characters'),
  description: z
    .string({ required_error: 'Description is required' })
    .trim()
    .min(5, 'Description must be at least 5 characters')
    .max(4000, 'Description must be at most 4000 characters'),
  priceCents: z.coerce
    .number({ required_error: 'priceCents is required' })
    .int('priceCents must be an integer')
    .positive('priceCents must be greater than 0'),
  stock: z.coerce
    .number({ required_error: 'stock is required' })
    .int('stock must be an integer')
    .min(0, 'stock must be >= 0'),
  isActive: z.boolean().optional().default(true),
  sellerId: z.coerce.number().int().positive().optional(),
});

const updateProductSchema = z
  .object({
    categoryId: z.coerce.number().int().positive().optional(),
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().min(5).max(4000).optional(),
    priceCents: z.coerce.number().int().positive().optional(),
    stock: z.coerce.number().int().min(0).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const router = Router();

router.get('/', validateQuery(listProductsQuerySchema), getProducts);
router.get('/:id', validateParams(productIdParamsSchema), getProduct);
router.post(
  '/',
  authenticate,
  authorizeRoles(USER_ROLES.SELLER, USER_ROLES.ADMIN),
  validateBody(createProductSchema),
  postProduct
);
router.patch(
  '/:id',
  authenticate,
  authorizeRoles(USER_ROLES.SELLER, USER_ROLES.ADMIN),
  validateParams(productIdParamsSchema),
  validateBody(updateProductSchema),
  patchProduct
);
router.delete(
  '/:id',
  authenticate,
  authorizeRoles(USER_ROLES.SELLER, USER_ROLES.ADMIN),
  validateParams(productIdParamsSchema),
  removeProduct
);

export default router;
