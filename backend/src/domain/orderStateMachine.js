import {
  ORDER_STATUSES,
  ORDER_STATUS_VALUES,
  ACTOR_ROLES,
} from '../models/constants.js';

export const ORDER_STATES = ORDER_STATUSES;
export const ORDER_STATE_LIST = ORDER_STATUS_VALUES;
const ORDER_STATE_SET = new Set(ORDER_STATE_LIST);

export const TERMINAL_STATES = Object.freeze([
  ORDER_STATES.DELIVERED,
  ORDER_STATES.CANCELLED,
]);

export const SIDE_EFFECTS = Object.freeze({
  RECORD_TRANSITION: 'RECORD_TRANSITION',
  RESTORE_STOCK: 'RESTORE_STOCK',
});

const GUARDS = Object.freeze({
  HAS_ORDER_ITEMS: Object.freeze({
    name: 'HAS_ORDER_ITEMS',
    message: 'Order must contain at least 1 item to be confirmed',
    check: ({ itemsCount }) => Number(itemsCount) >= 1,
  }),
  STOCK_NOT_RESTORED: Object.freeze({
    name: 'STOCK_NOT_RESTORED',
    message: 'Order stock has already been restored',
    check: ({ order }) => Boolean(order?.stockRestored) === false,
  }),
  HAS_EXTERNAL_SHIPMENT_ID: Object.freeze({
    name: 'HAS_EXTERNAL_SHIPMENT_ID',
    message: 'Order must have an externalShipmentId before shipping or delivery',
    check: ({ order }) =>
      typeof order?.externalShipmentId === 'string' &&
      order.externalShipmentId.trim().length > 0,
  }),
});

export const TRANSITIONS = Object.freeze({
  [ORDER_STATES.CREATED]: Object.freeze({
    [ORDER_STATES.CONFIRMED]: Object.freeze({
      allowedRoles: Object.freeze([
        ACTOR_ROLES.SELLER,
        ACTOR_ROLES.EXTERNAL_SYSTEM,
        ACTOR_ROLES.ADMIN,
      ]),
      guards: Object.freeze([GUARDS.HAS_ORDER_ITEMS]),
      sideEffects: Object.freeze([SIDE_EFFECTS.RECORD_TRANSITION]),
    }),
    [ORDER_STATES.CANCELLED]: Object.freeze({
      allowedRoles: Object.freeze([
        ACTOR_ROLES.CUSTOMER,
        ACTOR_ROLES.SELLER,
        ACTOR_ROLES.ADMIN,
      ]),
      guards: Object.freeze([GUARDS.STOCK_NOT_RESTORED]),
      sideEffects: Object.freeze([
        SIDE_EFFECTS.RESTORE_STOCK,
        SIDE_EFFECTS.RECORD_TRANSITION,
      ]),
    }),
  }),
  [ORDER_STATES.CONFIRMED]: Object.freeze({
    [ORDER_STATES.PACKED]: Object.freeze({
      allowedRoles: Object.freeze([ACTOR_ROLES.SELLER, ACTOR_ROLES.ADMIN]),
      guards: Object.freeze([]),
      sideEffects: Object.freeze([SIDE_EFFECTS.RECORD_TRANSITION]),
    }),
    [ORDER_STATES.CANCELLED]: Object.freeze({
      allowedRoles: Object.freeze([
        ACTOR_ROLES.CUSTOMER,
        ACTOR_ROLES.SELLER,
        ACTOR_ROLES.ADMIN,
      ]),
      guards: Object.freeze([GUARDS.STOCK_NOT_RESTORED]),
      sideEffects: Object.freeze([
        SIDE_EFFECTS.RESTORE_STOCK,
        SIDE_EFFECTS.RECORD_TRANSITION,
      ]),
    }),
  }),
  [ORDER_STATES.PACKED]: Object.freeze({
    [ORDER_STATES.SHIPPED]: Object.freeze({
      allowedRoles: Object.freeze([
        ACTOR_ROLES.SELLER,
        ACTOR_ROLES.EXTERNAL_SYSTEM,
        ACTOR_ROLES.ADMIN,
      ]),
      guards: Object.freeze([GUARDS.HAS_EXTERNAL_SHIPMENT_ID]),
      sideEffects: Object.freeze([SIDE_EFFECTS.RECORD_TRANSITION]),
    }),
  }),
  [ORDER_STATES.SHIPPED]: Object.freeze({
    [ORDER_STATES.DELIVERED]: Object.freeze({
      allowedRoles: Object.freeze([
        ACTOR_ROLES.EXTERNAL_SYSTEM,
        ACTOR_ROLES.ADMIN,
      ]),
      guards: Object.freeze([GUARDS.HAS_EXTERNAL_SHIPMENT_ID]),
      sideEffects: Object.freeze([SIDE_EFFECTS.RECORD_TRANSITION]),
    }),
  }),
  [ORDER_STATES.DELIVERED]: Object.freeze({}),
  [ORDER_STATES.CANCELLED]: Object.freeze({}),
});

export function isTerminalState(state) {
  return TERMINAL_STATES.includes(state);
}

export function getAllowedNextStates(fromState) {
  const fromConfig = TRANSITIONS[fromState];
  return fromConfig ? Object.keys(fromConfig) : [];
}

export function canActorAccessOrder(order, actor) {
  if (!order || !actor || !actor.role) {
    return false;
  }

  if (
    actor.role === ACTOR_ROLES.ADMIN ||
    actor.role === ACTOR_ROLES.EXTERNAL_SYSTEM
  ) {
    return true;
  }

  if (actor.role === ACTOR_ROLES.CUSTOMER) {
    return Number(order.customerId) === Number(actor.id);
  }

  if (actor.role === ACTOR_ROLES.SELLER) {
    return Number(order.sellerId) === Number(actor.id);
  }

  return false;
}

export function evaluateTransition({ order, toState, actor, itemsCount }) {
  if (!order || !ORDER_STATE_SET.has(order.status)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_CURRENT_STATE',
      message: `Unknown current order state '${order?.status}'`,
      details: [{ from: order?.status ?? null }],
    };
  }

  if (!ORDER_STATE_SET.has(toState)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_TARGET_STATE',
      message: `Unknown target order state '${toState}'`,
      details: [{ to: toState, validStates: ORDER_STATE_LIST }],
    };
  }

  const fromState = order.status;
  const allowedNextStates = getAllowedNextStates(fromState);

  // 1. Object-level ownership & actor check (blocks cross-customer / cross-seller probing)
  if (!canActorAccessOrder(order, actor)) {
    return {
      ok: false,
      statusCode: 403,
      code: 'FORBIDDEN_TRANSITION_ACTOR',
      message: `Actor with role '${actor?.role || 'UNKNOWN'}' is not authorized to modify order #${order.id}`,
      details: [{ from: fromState, to: toState, actorRole: actor?.role ?? null }],
    };
  }

  // 2. Self-transition (without matching Idempotency-Key)
  if (fromState === toState) {
    return {
      ok: false,
      statusCode: 409,
      code: 'ALREADY_IN_STATE',
      message: `Order is already in state '${fromState}'`,
      details: [{ from: fromState, to: toState, allowedNextStates }],
    };
  }

  // 3. Structural transition graph check
  const transitionRule = TRANSITIONS[fromState]?.[toState];
  if (!transitionRule) {
    return {
      ok: false,
      statusCode: 409,
      code: 'INVALID_STATE_TRANSITION',
      message: `Transition from '${fromState}' to '${toState}' is not allowed`,
      details: [{ from: fromState, to: toState, allowedNextStates }],
    };
  }

  // 4. Role authorization for this specific transition
  if (!transitionRule.allowedRoles.includes(actor.role)) {
    return {
      ok: false,
      statusCode: 403,
      code: 'FORBIDDEN_TRANSITION_ACTOR',
      message: `Actor role '${actor.role}' cannot transition order from '${fromState}' to '${toState}'`,
      details: [
        {
          from: fromState,
          to: toState,
          actorRole: actor.role,
          allowedRoles: [...transitionRule.allowedRoles],
        },
      ],
    };
  }

  // 5. Preconditions (guards)
  const resolvedItemsCount =
    itemsCount !== undefined
      ? itemsCount
      : Array.isArray(order.items)
        ? order.items.length
        : 0;

  for (const guard of transitionRule.guards) {
    if (!guard.check({ order, actor, itemsCount: resolvedItemsCount })) {
      return {
        ok: false,
        statusCode: 422,
        code: 'TRANSITION_PRECONDITION_FAILED',
        message: guard.message,
        details: [{ from: fromState, to: toState, guard: guard.name }],
      };
    }
  }

  return {
    ok: true,
    fromState,
    toState,
    sideEffects: [...transitionRule.sideEffects],
  };
}

export function getAllowedTransitionsForActor({ order, actor, itemsCount }) {
  if (!order || !ORDER_STATE_SET.has(order.status)) {
    return [];
  }

  return getAllowedNextStates(order.status).filter((toState) => {
    const result = evaluateTransition({ order, toState, actor, itemsCount });
    return result.ok;
  });
}
