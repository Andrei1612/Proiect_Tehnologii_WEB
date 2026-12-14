import { models as defaultModels } from '../models/index.js';
import {
  getCart,
  addCartItem,
  updateCartItemQuantity,
  removeCartItem,
  clearCart,
} from '../services/cartService.js';

export async function fetchCart(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const cart = await getCart(req.user.id, activeModels);
    return res.status(200).json(cart);
  } catch (err) {
    return next(err);
  }
}

export async function postCartItem(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const { created, item, cart } = await addCartItem(
      req.user.id,
      req.validatedBody,
      activeModels
    );
    return res.status(created ? 201 : 200).json({ item, cart });
  } catch (err) {
    return next(err);
  }
}

export async function patchCartItem(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const result = await updateCartItemQuantity(
      req.user.id,
      req.validatedParams.productId,
      req.validatedBody,
      activeModels
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function deleteCartItem(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const result = await removeCartItem(
      req.user.id,
      req.validatedParams.productId,
      activeModels
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function deleteCart(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const result = await clearCart(req.user.id, activeModels);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
