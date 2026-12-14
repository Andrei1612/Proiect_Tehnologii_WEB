import { models as defaultModels } from '../models/index.js';
import {
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
} from '../services/productService.js';

export async function getProducts(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const result = await listProducts(req.validatedQuery, activeModels);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getProduct(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const product = await getProductById(req.validatedParams.id, activeModels);
    return res.status(200).json({ product });
  } catch (err) {
    return next(err);
  }
}

export async function postProduct(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const product = await createProduct(req.validatedBody, req.user, activeModels);
    return res.status(201).json({ product });
  } catch (err) {
    return next(err);
  }
}

export async function patchProduct(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const product = await updateProduct(
      req.validatedParams.id,
      req.validatedBody,
      req.user,
      activeModels
    );
    return res.status(200).json({ product });
  } catch (err) {
    return next(err);
  }
}

export async function removeProduct(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const result = await deleteProduct(
      req.validatedParams.id,
      req.user,
      activeModels
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
