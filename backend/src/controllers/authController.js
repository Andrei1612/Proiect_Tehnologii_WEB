import { models as defaultModels } from '../models/index.js';
import {
  registerUser,
  loginUser,
  getCurrentUser,
} from '../services/authService.js';

export async function register(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const result = await registerUser(req.validatedBody, activeModels);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const result = await loginUser(req.validatedBody, activeModels);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function me(req, res, next) {
  try {
    const activeModels = req.app.locals.models || defaultModels;
    const user = await getCurrentUser(req.user.id, activeModels);
    return res.status(200).json({ user });
  } catch (err) {
    return next(err);
  }
}
