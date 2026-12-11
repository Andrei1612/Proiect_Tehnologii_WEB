import { AppError } from '../utils/AppError.js';

export function formatZodIssues(zodError) {
  return (zodError.issues || []).map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join('.') : '_root',
    message: issue.message,
  }));
}

export function validateBody(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      return next(
        AppError.badRequest(
          'Request body validation failed',
          formatZodIssues(result.error),
          'VALIDATION_ERROR'
        )
      );
    }
    req.validatedBody = result.data;
    req.body = result.data;
    return next();
  };
}

export function validateQuery(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.query ?? {});
    if (!result.success) {
      return next(
        AppError.badRequest(
          'Query parameter validation failed',
          formatZodIssues(result.error),
          'VALIDATION_ERROR'
        )
      );
    }
    req.validatedQuery = result.data;
    return next();
  };
}

export function validateParams(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.params ?? {});
    if (!result.success) {
      return next(
        AppError.badRequest(
          'Route parameter validation failed',
          formatZodIssues(result.error),
          'VALIDATION_ERROR'
        )
      );
    }
    req.validatedParams = result.data;
    return next();
  };
}
