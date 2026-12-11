export class AppError extends Error {
  constructor(statusCode, code, message, details = []) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = Array.isArray(details) ? details : [];
    Error.captureStackTrace?.(this, AppError);
  }

  static badRequest(message = 'Invalid request', details = [], code = 'VALIDATION_ERROR') {
    return new AppError(400, code, message, details);
  }

  static unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED') {
    return new AppError(401, code, message);
  }

  static forbidden(message = 'Access denied', code = 'FORBIDDEN') {
    return new AppError(403, code, message);
  }

  static notFound(message = 'Resource not found', code = 'NOT_FOUND') {
    return new AppError(404, code, message);
  }

  static conflict(message = 'Resource conflict', code = 'CONFLICT', details = []) {
    return new AppError(409, code, message, details);
  }

  static unprocessableEntity(
    message = 'Precondition failed',
    code = 'UNPROCESSABLE_ENTITY',
    details = []
  ) {
    return new AppError(422, code, message, details);
  }

  static badGateway(message = 'Upstream service error', code = 'BAD_GATEWAY', details = []) {
    return new AppError(502, code, message, details);
  }

  static gatewayTimeout(
    message = 'Upstream service timeout',
    code = 'GATEWAY_TIMEOUT',
    details = []
  ) {
    return new AppError(504, code, message, details);
  }
}
