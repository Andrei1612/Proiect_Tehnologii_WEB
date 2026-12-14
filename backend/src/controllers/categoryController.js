import { models as defaultModels } from '../models/index.js';
import { listCategories, createCategory } from '../services/categoryService.js';

export async function getAllCategories(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const data = await listCategories(activeModels);
    return res.status(200).json({ data });
  } catch (err) {
    return next(err);
  }
}

export async function postCategory(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const category = await createCategory(req.validatedBody, activeModels);
    return res.status(201).json({ category });
  } catch (err) {
    return next(err);
  }
}
