export const USER_ROLES = Object.freeze({
  CUSTOMER: 'CUSTOMER',
  SELLER: 'SELLER',
  ADMIN: 'ADMIN',
});

export const ORDER_STATUSES = Object.freeze({
  CREATED: 'CREATED',
  CONFIRMED: 'CONFIRMED',
  PACKED: 'PACKED',
  SHIPPED: 'SHIPPED',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
});

export const EXTERNAL_SYNC_STATUSES = Object.freeze({
  NOT_SENT: 'NOT_SENT',
  PENDING_RETRY: 'PENDING_RETRY',
  DISPATCHED: 'DISPATCHED',
  FAILED_PERMANENT: 'FAILED_PERMANENT',
});

export const ACTOR_ROLES = Object.freeze({
  CUSTOMER: 'CUSTOMER',
  SELLER: 'SELLER',
  ADMIN: 'ADMIN',
  EXTERNAL_SYSTEM: 'EXTERNAL_SYSTEM',
});

export const CALLBACK_OUTCOMES = Object.freeze({
  APPLIED: 'APPLIED',
  IGNORED_ILLEGAL_STATE: 'IGNORED_ILLEGAL_STATE',
  DUPLICATE: 'DUPLICATE',
});

export const EXTERNAL_ERROR_TYPES = Object.freeze({
  NONE: 'NONE',
  TIMEOUT: 'TIMEOUT',
  RATE_LIMIT_429: 'RATE_LIMIT_429',
  SERVER_5XX: 'SERVER_5XX',
  CLIENT_4XX: 'CLIENT_4XX',
  NETWORK: 'NETWORK',
});

export const USER_ROLE_VALUES = Object.freeze(Object.values(USER_ROLES));
export const ORDER_STATUS_VALUES = Object.freeze(Object.values(ORDER_STATUSES));
export const EXTERNAL_SYNC_STATUS_VALUES = Object.freeze(
  Object.values(EXTERNAL_SYNC_STATUSES)
);
export const ACTOR_ROLE_VALUES = Object.freeze(Object.values(ACTOR_ROLES));
export const CALLBACK_OUTCOME_VALUES = Object.freeze(
  Object.values(CALLBACK_OUTCOMES)
);
export const EXTERNAL_ERROR_TYPE_VALUES = Object.freeze(
  Object.values(EXTERNAL_ERROR_TYPES)
);
