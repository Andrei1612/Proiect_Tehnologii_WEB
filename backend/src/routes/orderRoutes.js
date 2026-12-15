import { Router } from 'express';
import { postDispatch } from '../controllers/deliveryController.js';
import { z } from 'zod';
import { USER_ROLES, ORDER_STATUS_VALUES } from '../models/constants.js';
import { authenticate } from '../middleware/auth.js';
import { authorizeRoles } from '../middleware/rbac.js';
import {
  validateBody,
  validateQuery,
  validateParams,
} from '../middleware/validate.js';
import {
  postCheckout,
  getOrders,
  getOrder,
  postOrderTransition,
} from '../controllers/orderController.js';

const checkoutSchema = z.object({
  shippingAddress: z
    .string({ required_error: 'shippingAddress is required' })
    .trim()
    .min(5, 'shippingAddress must be at least 5 characters')
    .max(500, 'shippingAddress must be at most 500 characters'),
});

const transitionSchema = z.object({
  toState: z.enum(ORDER_STATUS_VALUES, {
    message: `toState must be one of: ${ORDER_STATUS_VALUES.join(', ')}`,
  }),
  reason: z.string().trim().max(500).nullable().optional(),
});

const listOrdersQuerySchema = z.object({
  status: z.enum(ORDER_STATUS_VALUES).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const orderIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

const router = Router();

router.use(authenticate);

router.post(
  '/checkout',
  authorizeRoles(USER_ROLES.CUSTOMER),
  validateBody(checkoutSchema),
  postCheckout
);
router.get('/', validateQuery(listOrdersQuerySchema), getOrders);
router.get('/:id', validateParams(orderIdParamsSchema), getOrder);
router.post(
  '/:id/dispatch',
  authorizeRoles(USER_ROLES.SELLER, USER_ROLES.ADMIN),
  validateParams(orderIdParamsSchema),
  postDispatch
);
router.post(
  '/:id/transition',
  validateParams(orderIdParamsSchema),
  validateBody(transitionSchema),
  postOrderTransition
);

export default router;
