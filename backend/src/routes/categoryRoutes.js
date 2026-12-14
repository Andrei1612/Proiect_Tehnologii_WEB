import { Router } from 'express';
import { z } from 'zod';
import { USER_ROLES } from '../models/constants.js';
import { authenticate } from '../middleware/auth.js';
import { authorizeRoles } from '../middleware/rbac.js';
import { validateBody } from '../middleware/validate.js';
import {
  getAllCategories,
  postCategory,
} from '../controllers/categoryController.js';

const createCategorySchema = z.object({
  name: z
    .string({ required_error: 'Category name is required' })
    .trim()
    .min(2, 'Category name must be at least 2 characters')
    .max(80, 'Category name must be at most 80 characters'),
  slug: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).nullable().optional(),
});

const router = Router();

router.get('/', getAllCategories);
router.post(
  '/',
  authenticate,
  authorizeRoles(USER_ROLES.ADMIN, USER_ROLES.SELLER),
  validateBody(createCategorySchema),
  postCategory
);

export default router;
