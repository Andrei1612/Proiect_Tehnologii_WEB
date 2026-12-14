import { describe, it, expect } from 'vitest';
import {
  ORDER_STATES,
  ORDER_STATE_LIST,
  TERMINAL_STATES,
  TRANSITIONS,
  SIDE_EFFECTS,
  isTerminalState,
  getAllowedNextStates,
  canActorAccessOrder,
  evaluateTransition,
  getAllowedTransitionsForActor,
} from '../../src/domain/orderStateMachine.js';
import { ACTOR_ROLES } from '../../src/models/constants.js';

const baseOrder = (overrides = {}) => ({
  id: 101,
  customerId: 10,
  sellerId: 20,
  status: ORDER_STATES.CREATED,
  externalShipmentId: null,
  stockRestored: false,
  ...overrides,
});

const actors = {
  ownerCustomer: { id: 10, role: ACTOR_ROLES.CUSTOMER },
  otherCustomer: { id: 11, role: ACTOR_ROLES.CUSTOMER },
  ownerSeller: { id: 20, role: ACTOR_ROLES.SELLER },
  otherSeller: { id: 21, role: ACTOR_ROLES.SELLER },
  admin: { id: 1, role: ACTOR_ROLES.ADMIN },
  externalSystem: { id: null, role: ACTOR_ROLES.EXTERNAL_SYSTEM },
};

describe('Order State Machine (STA) — pure domain unit tests', () => {
  it('defines 6 states with DELIVERED and CANCELLED as terminal states', () => {
    expect(ORDER_STATE_LIST).toHaveLength(6);
    expect(TERMINAL_STATES).toEqual([
      ORDER_STATES.DELIVERED,
      ORDER_STATES.CANCELLED,
    ]);
    expect(isTerminalState(ORDER_STATES.DELIVERED)).toBe(true);
    expect(isTerminalState(ORDER_STATES.CANCELLED)).toBe(true);
    expect(isTerminalState(ORDER_STATES.CREATED)).toBe(false);
    expect(getAllowedNextStates(ORDER_STATES.DELIVERED)).toEqual([]);
    expect(getAllowedNextStates(ORDER_STATES.CANCELLED)).toEqual([]);
    expect(getAllowedNextStates(ORDER_STATES.CREATED)).toEqual([
      ORDER_STATES.CONFIRMED,
      ORDER_STATES.CANCELLED,
    ]);
  });

  describe('Valid transitions for every authorized actor', () => {
    const validCases = [
      {
        from: ORDER_STATES.CREATED,
        to: ORDER_STATES.CONFIRMED,
        allowedActors: [actors.ownerSeller, actors.externalSystem, actors.admin],
        orderOverrides: {},
        expectedEffects: [SIDE_EFFECTS.RECORD_TRANSITION],
      },
      {
        from: ORDER_STATES.CREATED,
        to: ORDER_STATES.CANCELLED,
        allowedActors: [actors.ownerCustomer, actors.ownerSeller, actors.admin],
        orderOverrides: { stockRestored: false },
        expectedEffects: [
          SIDE_EFFECTS.RESTORE_STOCK,
          SIDE_EFFECTS.RECORD_TRANSITION,
        ],
      },
      {
        from: ORDER_STATES.CONFIRMED,
        to: ORDER_STATES.PACKED,
        allowedActors: [actors.ownerSeller, actors.admin],
        orderOverrides: {},
        expectedEffects: [SIDE_EFFECTS.RECORD_TRANSITION],
      },
      {
        from: ORDER_STATES.CONFIRMED,
        to: ORDER_STATES.CANCELLED,
        allowedActors: [actors.ownerCustomer, actors.ownerSeller, actors.admin],
        orderOverrides: { stockRestored: false },
        expectedEffects: [
          SIDE_EFFECTS.RESTORE_STOCK,
          SIDE_EFFECTS.RECORD_TRANSITION,
        ],
      },
      {
        from: ORDER_STATES.PACKED,
        to: ORDER_STATES.SHIPPED,
        allowedActors: [actors.ownerSeller, actors.externalSystem, actors.admin],
        orderOverrides: { externalShipmentId: 'shp-101' },
        expectedEffects: [SIDE_EFFECTS.RECORD_TRANSITION],
      },
      {
        from: ORDER_STATES.SHIPPED,
        to: ORDER_STATES.DELIVERED,
        allowedActors: [actors.externalSystem, actors.admin],
        orderOverrides: { externalShipmentId: 'shp-101' },
        expectedEffects: [SIDE_EFFECTS.RECORD_TRANSITION],
      },
    ];

    for (const tc of validCases) {
      for (const actor of tc.allowedActors) {
        it(`allows ${tc.from} -> ${tc.to} by ${actor.role}`, () => {
          const result = evaluateTransition({
            order: baseOrder({ status: tc.from, ...tc.orderOverrides }),
            toState: tc.to,
            actor,
            itemsCount: 2,
          });

          expect(result).toEqual({
            ok: true,
            fromState: tc.from,
            toState: tc.to,
            sideEffects: tc.expectedEffects,
          });
        });
      }
    }
  });

  describe('Illegal transitions (exhaustive 6x6 matrix)', () => {
    for (const fromState of ORDER_STATE_LIST) {
      for (const toState of ORDER_STATE_LIST) {
        if (fromState === toState) {
          it(`rejects self-transition ${fromState} -> ${toState} with 409 ALREADY_IN_STATE`, () => {
            const result = evaluateTransition({
              order: baseOrder({
                status: fromState,
                externalShipmentId: 'shp-101',
              }),
              toState,
              actor: actors.admin,
              itemsCount: 1,
            });

            expect(result.ok).toBe(false);
            expect(result.statusCode).toBe(409);
            expect(result.code).toBe('ALREADY_IN_STATE');
            expect(result.details[0].allowedNextStates).toEqual(
              getAllowedNextStates(fromState)
            );
          });
          continue;
        }

        if (!TRANSITIONS[fromState][toState]) {
          it(`rejects illegal transition ${fromState} -> ${toState} with 409 INVALID_STATE_TRANSITION`, () => {
            const result = evaluateTransition({
              order: baseOrder({
                status: fromState,
                externalShipmentId: 'shp-101',
              }),
              toState,
              actor: actors.admin,
              itemsCount: 1,
            });

            expect(result.ok).toBe(false);
            expect(result.statusCode).toBe(409);
            expect(result.code).toBe('INVALID_STATE_TRANSITION');
            expect(result.details[0]).toEqual({
              from: fromState,
              to: toState,
              allowedNextStates: getAllowedNextStates(fromState),
            });
          });
        }
      }
    }
  });

  describe('Unauthorized actors and cross-owner isolation (403 FORBIDDEN_TRANSITION_ACTOR)', () => {
    const unauthorizedRoleCases = [
      {
        from: ORDER_STATES.CREATED,
        to: ORDER_STATES.CONFIRMED,
        actor: actors.ownerCustomer,
      },
      {
        from: ORDER_STATES.CREATED,
        to: ORDER_STATES.CANCELLED,
        actor: actors.externalSystem,
      },
      {
        from: ORDER_STATES.CONFIRMED,
        to: ORDER_STATES.PACKED,
        actor: actors.ownerCustomer,
      },
      {
        from: ORDER_STATES.CONFIRMED,
        to: ORDER_STATES.PACKED,
        actor: actors.externalSystem,
      },
      {
        from: ORDER_STATES.CONFIRMED,
        to: ORDER_STATES.CANCELLED,
        actor: actors.externalSystem,
      },
      {
        from: ORDER_STATES.PACKED,
        to: ORDER_STATES.SHIPPED,
        actor: actors.ownerCustomer,
      },
      {
        from: ORDER_STATES.SHIPPED,
        to: ORDER_STATES.DELIVERED,
        actor: actors.ownerCustomer,
      },
      {
        from: ORDER_STATES.SHIPPED,
        to: ORDER_STATES.DELIVERED,
        actor: actors.ownerSeller,
      },
    ];

    for (const tc of unauthorizedRoleCases) {
      it(`rejects ${tc.actor.role} attempting ${tc.from} -> ${tc.to}`, () => {
        const result = evaluateTransition({
          order: baseOrder({ status: tc.from, externalShipmentId: 'shp-101' }),
          toState: tc.to,
          actor: tc.actor,
          itemsCount: 1,
        });

        expect(result.ok).toBe(false);
        expect(result.statusCode).toBe(403);
        expect(result.code).toBe('FORBIDDEN_TRANSITION_ACTOR');
      });
    }

    it('rejects cross-seller and cross-customer access regardless of state', () => {
      expect(canActorAccessOrder(baseOrder(), actors.otherSeller)).toBe(false);
      expect(canActorAccessOrder(baseOrder(), actors.otherCustomer)).toBe(false);
      expect(canActorAccessOrder(baseOrder(), actors.ownerSeller)).toBe(true);
      expect(canActorAccessOrder(baseOrder(), actors.ownerCustomer)).toBe(true);
      expect(canActorAccessOrder(baseOrder(), actors.admin)).toBe(true);
      expect(canActorAccessOrder(baseOrder(), actors.externalSystem)).toBe(true);

      const crossSeller = evaluateTransition({
        order: baseOrder({ status: ORDER_STATES.CREATED }),
        toState: ORDER_STATES.CONFIRMED,
        actor: actors.otherSeller,
        itemsCount: 2,
      });
      expect(crossSeller.statusCode).toBe(403);
      expect(crossSeller.code).toBe('FORBIDDEN_TRANSITION_ACTOR');

      const crossCustomer = evaluateTransition({
        order: baseOrder({ status: ORDER_STATES.CREATED }),
        toState: ORDER_STATES.CANCELLED,
        actor: actors.otherCustomer,
        itemsCount: 2,
      });
      expect(crossCustomer.statusCode).toBe(403);
      expect(crossCustomer.code).toBe('FORBIDDEN_TRANSITION_ACTOR');
    });
  });

  describe('Preconditions / Guards (422 TRANSITION_PRECONDITION_FAILED)', () => {
    it('blocks CREATED -> CONFIRMED when itemsCount is 0', () => {
      const result = evaluateTransition({
        order: baseOrder({ status: ORDER_STATES.CREATED }),
        toState: ORDER_STATES.CONFIRMED,
        actor: actors.ownerSeller,
        itemsCount: 0,
      });

      expect(result.ok).toBe(false);
      expect(result.statusCode).toBe(422);
      expect(result.code).toBe('TRANSITION_PRECONDITION_FAILED');
      expect(result.details[0].guard).toBe('HAS_ORDER_ITEMS');
    });

    it('blocks CREATED -> CANCELLED and CONFIRMED -> CANCELLED when stockRestored is already true', () => {
      for (const fromState of [ORDER_STATES.CREATED, ORDER_STATES.CONFIRMED]) {
        const result = evaluateTransition({
          order: baseOrder({ status: fromState, stockRestored: true }),
          toState: ORDER_STATES.CANCELLED,
          actor: actors.ownerCustomer,
          itemsCount: 1,
        });

        expect(result.ok).toBe(false);
        expect(result.statusCode).toBe(422);
        expect(result.code).toBe('TRANSITION_PRECONDITION_FAILED');
        expect(result.details[0].guard).toBe('STOCK_NOT_RESTORED');
      }
    });

    it('blocks PACKED -> SHIPPED and SHIPPED -> DELIVERED when externalShipmentId is missing', () => {
      const packToShip = evaluateTransition({
        order: baseOrder({
          status: ORDER_STATES.PACKED,
          externalShipmentId: null,
        }),
        toState: ORDER_STATES.SHIPPED,
        actor: actors.ownerSeller,
        itemsCount: 1,
      });
      expect(packToShip.statusCode).toBe(422);
      expect(packToShip.code).toBe('TRANSITION_PRECONDITION_FAILED');
      expect(packToShip.details[0].guard).toBe('HAS_EXTERNAL_SHIPMENT_ID');

      const shipToDeliver = evaluateTransition({
        order: baseOrder({
          status: ORDER_STATES.SHIPPED,
          externalShipmentId: '   ',
        }),
        toState: ORDER_STATES.DELIVERED,
        actor: actors.externalSystem,
        itemsCount: 1,
      });
      expect(shipToDeliver.statusCode).toBe(422);
      expect(shipToDeliver.code).toBe('TRANSITION_PRECONDITION_FAILED');
      expect(shipToDeliver.details[0].guard).toBe('HAS_EXTERNAL_SHIPMENT_ID');
    });
  });

  describe('Invalid state handling and allowed-transitions helper', () => {
    it('rejects unknown current or target states with 400', () => {
      const badTarget = evaluateTransition({
        order: baseOrder(),
        toState: 'UNKNOWN_STATE',
        actor: actors.admin,
        itemsCount: 1,
      });
      expect(badTarget.statusCode).toBe(400);
      expect(badTarget.code).toBe('INVALID_TARGET_STATE');

      const badCurrent = evaluateTransition({
        order: baseOrder({ status: 'CORRUPT_STATE' }),
        toState: ORDER_STATES.CONFIRMED,
        actor: actors.admin,
        itemsCount: 1,
      });
      expect(badCurrent.statusCode).toBe(400);
      expect(badCurrent.code).toBe('INVALID_CURRENT_STATE');
    });

    it('computes allowed next transitions for a given actor and order state', () => {
      expect(
        getAllowedTransitionsForActor({
          order: baseOrder({ status: ORDER_STATES.CREATED }),
          actor: actors.ownerCustomer,
          itemsCount: 2,
        })
      ).toEqual([ORDER_STATES.CANCELLED]);

      expect(
        getAllowedTransitionsForActor({
          order: baseOrder({ status: ORDER_STATES.CREATED }),
          actor: actors.ownerSeller,
          itemsCount: 2,
        })
      ).toEqual([ORDER_STATES.CONFIRMED, ORDER_STATES.CANCELLED]);

      expect(
        getAllowedTransitionsForActor({
          order: baseOrder({
            status: ORDER_STATES.PACKED,
            externalShipmentId: null,
          }),
          actor: actors.ownerSeller,
          itemsCount: 2,
        })
      ).toEqual([]);
    });
  });
});
