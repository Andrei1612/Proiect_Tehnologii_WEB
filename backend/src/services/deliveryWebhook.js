import { Transaction } from 'sequelize';
import { AppError } from '../utils/AppError.js';
import { transitionOrder } from './orderService.js';

export const targets = Object.freeze({
  SHIPMENT_CONFIRMED: 'CONFIRMED',
  SHIPMENT_DISPATCHED: 'SHIPPED',
  SHIPMENT_DELIVERED: 'DELIVERED',
});

// SQLite :memory: shares one connection. Queue callbacks per database so
// concurrent requests cannot start overlapping transactions on that connection.
const queues = new WeakMap();

export function processEvent(event, db) {
  const previous = queues.get(db.sequelize) || Promise.resolve();
  const task = previous.then(() => db.sequelize.transaction(
    { type: Transaction.TYPES.IMMEDIATE },
    transaction => applyEvent(event, db, transaction)
  ));
  queues.set(db.sequelize, task.catch(() => {}));
  return task;
}

async function applyEvent(event, db, transaction) {
  const { eventId, eventType, orderId, shipmentId } = event;
  const existing = await db.ExternalCallbackLog.findOne({ where: { eventId }, transaction });
  if (existing) return 'duplicate_ignored';

  const order = await db.Order.findByPk(orderId, { transaction });
  if (!order) throw AppError.notFound('Unknown order', 'ORDER_NOT_FOUND');
  if (order.externalShipmentId !== shipmentId) {
    throw AppError.conflict('Shipment does not match order', 'SHIPMENT_MISMATCH');
  }

  const log = await db.ExternalCallbackLog.create({
    eventId, eventType, orderId, payloadJson: JSON.stringify(event), outcome: 'APPLIED',
  }, { transaction });

  try {
    await transitionOrder({
      orderId, toState: targets[eventType], actor: { role: 'EXTERNAL_SYSTEM' },
      reason: eventType, transaction,
    }, db);
    return 'applied';
  } catch (error) {
    if (!(error instanceof AppError) || ![
      'ALREADY_IN_STATE', 'INVALID_STATE_TRANSITION', 'TRANSITION_PRECONDITION_FAILED',
    ].includes(error.code)) throw error;

    await log.update({ outcome: 'IGNORED_ILLEGAL_STATE' }, { transaction });
    return 'ignored_illegal_state';
  }
}
