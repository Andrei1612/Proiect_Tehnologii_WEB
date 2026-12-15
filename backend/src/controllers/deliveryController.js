import { z } from 'zod';
import { verifyHmacSignature } from '../utils/crypto.js';
import { AppError } from '../utils/AppError.js';
import { dispatchOrder } from '../services/deliveryClient.js';
import { processEvent, targets } from '../services/deliveryWebhook.js';

const schema = z.object({
  eventId: z.string().trim().min(1).max(128),
  shipmentId: z.string().trim().min(1).max(255),
  orderId: z.number().int().positive(),
  eventType: z.enum(Object.keys(targets)),
});

export async function postDispatch(req, res, next) {
  try {
    const { models, delivery } = req.app.locals;
    res.json(await dispatchOrder(req.validatedParams.id, req.user, models, delivery));
  } catch (error) {
    next(error);
  }
}

export async function postDeliveryWebhook(req, res, next) {
  try {
    const { models, delivery } = req.app.locals;
    const signature = req.get('X-Webhook-Signature');
    if (!delivery.webhookSecret || !Buffer.isBuffer(req.body) ||
        !verifyHmacSignature(req.body, signature, delivery.webhookSecret)) {
      throw AppError.unauthorized('Invalid webhook signature', 'INVALID_SIGNATURE');
    }
    let payload;
    try {
      payload = JSON.parse(req.body.toString('utf8'));
    } catch {
      throw AppError.badRequest('Invalid webhook JSON');
    }
    const event = schema.parse(payload);
    const status = await processEvent(event, models);
    res.status(status === 'ignored_illegal_state' ? 409 : 200).json({ status, eventId: event.eventId });
  } catch (error) {
    next(error);
  }
}
