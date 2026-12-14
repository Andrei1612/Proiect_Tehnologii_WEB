import { models as defaultModels } from '../models/index.js';
import {
  checkoutCart,
  listOrders,
  getOrderById,
} from '../services/orderService.js';

export async function postCheckout(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const idempotencyKey = req.get('Idempotency-Key') || null;
    const result = await checkoutCart(
      {
        customer: req.user,
        shippingAddress: req.validatedBody.shippingAddress,
        idempotencyKey,
      },
      activeModels
    );
    return res.status(result.idempotent ? 200 : 201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getOrders(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const result = await listOrders(req.validatedQuery, req.user, activeModels);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getOrder(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const order = await getOrderById(
      req.validatedParams.id,
      req.user,
      activeModels
    );
    return res.status(200).json({ order });
  } catch (err) {
    return next(err);
  }
}
