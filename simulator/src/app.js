import express from 'express';
import cors from 'cors';
import { createHash, createHmac, randomUUID } from 'node:crypto';

const modes = ['NONE', 'RATE_LIMIT_429', 'SERVER_ERROR_500', 'TIMEOUT', 'FAIL_FIRST_N', 'BAD_REQUEST_400'];
const events = ['SHIPMENT_CONFIRMED', 'SHIPMENT_DISPATCHED', 'SHIPMENT_DELIVERED'];
const positiveId = value => Number.isSafeInteger(value) && value > 0;
const validText = value => typeof value === 'string' && value.trim().length > 0;

export function createSimulatorApp(options = {}) {
  const app = express();
  const shipments = new Map();
  const attempts = new Map();
  let faults = { mode: 'NONE' };

  app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));
  app.use(express.json());
  app.get('/health', (_req, res) => res.json({
    status: 'ok', service: 'delivery-simulator',
    timestamp: new Date().toISOString(), uptimeSeconds: Math.round(process.uptime()),
  }));

  app.post('/_control/reset', (_req, res) => {
    attempts.clear();
    faults = { mode: 'NONE' };
    res.json(faults);
  });

  app.post('/_control/faults', (req, res) => {
    const { mode, delayMs = 2000, failFirstN = 2, statusCode = 500 } = req.body ?? {};
    if (!modes.includes(mode) || !positiveId(delayMs) || delayMs > 30000 ||
        !Number.isInteger(failFirstN) || failFirstN < 0 || ![429, 500].includes(statusCode)) {
      return res.status(400).json({ error: 'Invalid fault configuration' });
    }
    attempts.clear();
    faults = { mode, delayMs, failFirstN, statusCode };
    res.json(faults);
  });

  app.post('/shipments', (req, res) => {
    const key = req.get('Idempotency-Key');
    const { orderId, sellerId, shippingAddress, items, callbackUrl } = req.body ?? {};
    const backend = options.backendPublicUrl || process.env.BACKEND_PUBLIC_URL || 'http://localhost:4000';
    if (!validText(key) || !positiveId(orderId) || !positiveId(sellerId) ||
        !validText(shippingAddress) || !Array.isArray(items) || !items.length ||
        callbackUrl !== new URL('/api/webhooks/delivery', backend).href) {
      return res.status(400).json({ error: 'Invalid shipment' });
    }

    const mode = req.get('X-Fault-Mode') || faults.mode;
    const count = (attempts.get(key) || 0) + 1;
    attempts.set(key, count);
    if (!modes.includes(mode) || mode === 'BAD_REQUEST_400') return res.sendStatus(400);
    if (mode === 'RATE_LIMIT_429') return res.set('Retry-After', '1').sendStatus(429);
    if (mode === 'SERVER_ERROR_500') return res.sendStatus(500);
    if (mode === 'FAIL_FIRST_N' && count <= (faults.failFirstN ?? 2)) {
      if (faults.statusCode === 429) return res.set('Retry-After', '1').sendStatus(429);
      return res.sendStatus(500);
    }

    const shipmentId = createHash('sha256').update(key).digest('hex');
    const existing = shipments.get(shipmentId);
    if (existing && existing.orderId !== orderId) return res.sendStatus(409);
    if (!existing) shipments.set(shipmentId, { orderId, callbackUrl });
    const accept = () => res.status(201).json({ shipmentId, status: 'ACCEPTED' });
    if (mode !== 'TIMEOUT') return accept();
    const timer = setTimeout(accept, faults.delayMs ?? 2000);
    res.on('close', () => clearTimeout(timer));
  });

  app.post('/shipments/:shipmentId/trigger-callback', async (req, res) => {
    const { shipmentId } = req.params;
    const shipment = shipments.get(shipmentId);
    if (!shipment) return res.sendStatus(404);
    const { eventType, eventId = randomUUID(), duplicateCount = 1, concurrent = false } = req.body ?? {};
    if (!events.includes(eventType) || !validText(eventId) || eventId.length > 128 ||
        !positiveId(duplicateCount) || duplicateCount > 5 || typeof concurrent !== 'boolean') {
      return res.status(400).json({ error: 'Invalid event' });
    }
    const secret = options.webhookSecret || process.env.WEBHOOK_SECRET;
    if (!secret) return res.status(503).json({ error: 'Configure WEBHOOK_SECRET' });
    const body = JSON.stringify({ eventId, eventType, shipmentId, orderId: shipment.orderId });
    const signature = createHmac('sha256', secret).update(body).digest('hex');
    async function send() {
      const response = await fetch(shipment.callbackUrl, {
        method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', 'X-Webhook-Signature': signature },
      });
      return { status: response.status, body: await response.json() };
    }
    try {
      const results = [];
      if (concurrent) results.push(...await Promise.all(Array.from({ length: duplicateCount }, send)));
      else for (let i = 0; i < duplicateCount; i++) results.push(await send());
      res.json({ eventId, results });
    } catch {
      res.status(502).json({ error: 'Callback failed', eventId });
    }
  });

  app.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND' } }));
  app.use((_err, _req, res, _next) => res.status(400).json({ error: 'Invalid request' }));
  return app;
}

export default createSimulatorApp();
