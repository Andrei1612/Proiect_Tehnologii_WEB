import { ZodError } from 'zod';
import { AppError } from '../utils/AppError.js';
import { formatZodIssues } from './validate.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
      details: [],
    },
  });
}

export function errorHandler(err, req, res, _next) {
  // Known application error
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
  }

  // Malformed JSON body from express.json()
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON payload',
        details: [],
      },
    });
  }

  // Direct Zod validation error
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: formatZodIssues(err),
      },
    });
  }

  // Sequelize unique constraint error
  if (err?.name === 'SequelizeUniqueConstraintError') {
    const details = (err.errors || []).map((item) => ({
      field: item.path || 'unknown',
      message: item.message || 'Value must be unique',
    }));
    return res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'A resource with the same unique identifier already exists',
        details,
      },
    });
  }

  // Sequelize validation error
  if (err?.name === 'SequelizeValidationError') {
    const details = (err.errors || []).map((item) => ({
      field: item.path || 'unknown',
      message: item.message || 'Invalid value',
    }));
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Database validation failed',
        details,
      },
    });
  }

  // Sequelize foreign key constraint error
  if (err?.name === 'SequelizeForeignKeyConstraintError') {
    return res.status(400).json({
      error: {
        code: 'INVALID_REFERENCE',
        message: 'Referenced resource does not exist',
        details: [],
      },
    });
  }

  // Unexpected internal error: log safely without secrets and never expose stack/details
  logger.error('Unhandled request error', {
    method: req.method,
    path: req.originalUrl,
    errorName: err?.name || 'Error',
  });

  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
      details: [],
    },
  });
}
