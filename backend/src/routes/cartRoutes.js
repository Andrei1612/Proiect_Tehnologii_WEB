import { Router } from 'express';
import { z } from 'zod';
import { USER_ROLES } from '../models/constants.js';
import { authenticate } from '../middleware/auth.js';
import { authorizeRoles } from '../middleware/rbac.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import {
  fetchCart,
  postCartItem,
  patchCartItem,
  deleteCartItem,
  deleteCart,
} from '../controllers/cartController.js';

const addItemSchema = z.object({
  productId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive().max(1000),
});

const updateItemSchema = z.object({
  quantity: z.coerce.number().int().positive().max(1000),
});

const productIdParamSchema = z.object({
  productId: z.coerce.number().int().positive(),
});

const router = Router();

router.use(authenticate, authorizeRoles(USER_ROLES.CUSTOMER));

router.get('/', fetchCart);
router.post('/items', validateBody(addItemSchema), postCartItem);
router.patch(
  '/items/:productId',
  validateParams(productIdParamSchema),
  validateBody(updateItemSchema),
  patchCartItem
);
router.delete(
  '/items/:productId',
  validateParams(productIdParamSchema),
  deleteCartItem
);
router.delete('/', deleteCart);

export default router;
