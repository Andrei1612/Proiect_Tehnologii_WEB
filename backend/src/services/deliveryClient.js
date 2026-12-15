import { setTimeout as sleep } from 'node:timers/promises';
import { AppError } from '../utils/AppError.js';
import { getOrderById } from './orderService.js';

export function retryDelay(attempt, retryAfter, random = Math.random) {
  const backoff = 100 * 2 ** (attempt - 1) + Math.floor(random() * 100);
  const wait = /^\d+$/.test(retryAfter)
    ? Number(retryAfter) * 1000
    : Date.parse(retryAfter) - Date.now();
  return Math.min(5000, Math.max(backoff, wait || 0));
}

export function classifyStatus(status) {
  if (status === 429) return 'RATE_LIMIT_429';
  if (status >= 500) return 'SERVER_5XX';
  if (status >= 400) return 'CLIENT_4XX';
  return null;
}

export function shouldRetry(errorType) {
  return ['RATE_LIMIT_429', 'SERVER_5XX', 'NETWORK', 'TIMEOUT'].includes(errorType);
}

async function attemptShipment(config, key, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.externalTimeoutMs);
  let httpStatus = null;
  try {
    const response = await fetch(new URL('/shipments', config.simulatorUrl), {
      method: 'POST', signal: controller.signal, redirect: 'manual', body,
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    });
    httpStatus = response.status;
    const raw = await response.text();
    if (!response.ok) {
      return {
        httpStatus, errorType: classifyStatus(httpStatus) || 'INVALID_RESPONSE',
        retryAfter: httpStatus === 429 ? response.headers.get('retry-after') : null,
      };
    }
    const result = JSON.parse(raw);
    if (result?.status !== 'ACCEPTED' || typeof result.shipmentId !== 'string' ||
        !result.shipmentId.trim() || result.shipmentId.length > 255) {
      return { httpStatus, errorType: 'INVALID_RESPONSE' };
    }
    return { httpStatus, shipmentId: result.shipmentId, errorType: null };
  } catch (error) {
    if (controller.signal.aborted) return { httpStatus, errorType: 'TIMEOUT' };
    return { httpStatus, errorType: error instanceof SyntaxError ? 'INVALID_RESPONSE' : 'NETWORK' };
  } finally {
    clearTimeout(timer);
  }
}

export async function dispatchOrder(orderId, actor, db, config) {
  const order = await getOrderById(orderId, actor, db);
  if (order.externalShipmentId) return { order, idempotent: true };
  if (order.status !== 'PACKED') {
    throw AppError.conflict('Only packed orders can be dispatched', 'ORDER_NOT_PACKED');
  }
  const idempotencyKey = 'order-dispatch-' + orderId;
  const body = JSON.stringify({
    orderId, sellerId: order.sellerId, shippingAddress: order.shippingAddress,
    items: order.items.map(({ productId, quantity }) => ({ productId, quantity })),
    callbackUrl: new URL('/api/webhooks/delivery', config.backendPublicUrl).href,
  });
  const maxRetries = config.externalMaxRetries;
  if (!Number.isSafeInteger(maxRetries) || maxRetries < 0 || maxRetries > 10) {
    throw new Error('Invalid EXTERNAL_MAX_RETRIES');
  }

  for (let attemptNumber = 1; attemptNumber <= maxRetries + 1; attemptNumber++) {
    const start = performance.now();
    const result = await attemptShipment(config, idempotencyKey, body);
    const latencyMs = Math.round(performance.now() - start);
    const { errorType, httpStatus, shipmentId } = result;
    await db.ExternalCallLog.create({
      orderId, idempotencyKey, attemptNumber, httpStatus, latencyMs,
      errorType: errorType === 'INVALID_RESPONSE' ? null : errorType ?? 'NONE',
    });

    const retry = shouldRetry(errorType) && attemptNumber <= maxRetries;
    const [updated] = await db.Order.update({
      externalSyncStatus: shipmentId ? 'DISPATCHED' : retry ? 'PENDING_RETRY' : 'FAILED_PERMANENT',
      externalAttempts: attemptNumber,
      lastExternalError: errorType,
      externalShipmentId: shipmentId ?? null,
    }, { where: { id: orderId, externalShipmentId: null } });

    if (shipmentId || !updated) {
      return { order: await getOrderById(orderId, actor, db), idempotent: !updated };
    }
    if (!retry) {
      const failure = errorType === 'TIMEOUT' ? AppError.gatewayTimeout : AppError.badGateway;
      throw failure('Delivery request failed', 'DISPATCH_FAILED', [
        { attemptNumber, httpStatus, errorType },
      ]);
    }
    await (config.sleep || sleep)(retryDelay(attemptNumber, result.retryAfter));
  }
}
