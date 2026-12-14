# Dovezi de Verificare — Pachetul Arhitectural `STA` (Fluxuri cu Stări)

> **Proiect:** Marketplace și gestiunea comenzilor (Tema 6)  
> **Pachet:** `STA` — Fluxuri cu stări  
> **ADR asociat:** [001-sta-explicit-state-machine.md](../adr/001-sta-explicit-state-machine.md)  
> **Sursă de adevăr:** [SPEC.md](../../SPEC.md) (Secțiunea 4)

---

## 1. Componente implementate

| Fișier | Responsabilitate |
| :--- | :--- |
| [`backend/src/domain/orderStateMachine.js`](../../backend/src/domain/orderStateMachine.js) | Modul pur declarativ cu cele 6 stări (`CREATED`, `CONFIRMED`, `PACKED`, `SHIPPED`, `DELIVERED`, `CANCELLED`), matricea `TRANSITIONS`, verificarea de ownership (`canActorAccessOrder`), gardieni (`HAS_ORDER_ITEMS`, `STOCK_NOT_RESTORED`, `HAS_EXTERNAL_SHIPMENT_ID`) și `evaluateTransition`. |
| [`backend/src/services/orderService.js`](../../backend/src/services/orderService.js) | Funcția `transitionOrder` rulează într-o tranzacție Sequelize cu update condiționat (`WHERE id = ? AND status = fromState`), verificare idempotență pe `(orderId, requestKey, toState)`, restaurare atomică de stoc protejată prin `stockRestored = false -> true` și audit în `OrderStateTransition`. |
| [`backend/src/controllers/orderController.js`](../../backend/src/controllers/orderController.js) & [`backend/src/routes/orderRoutes.js`](../../backend/src/routes/orderRoutes.js) | Expun exclusiv `POST /api/orders/:id/transition` (cu validare Zod pentru `toState`/`reason` și citire `Idempotency-Key`); nu există rute de actualizare arbitrară a câmpului `Order.status`. |
| [`backend/tests/unit/orderStateMachine.test.js`](../../backend/tests/unit/orderStateMachine.test.js) | 61 teste unitare pure care acoperă exhaustiv matricea `6 x 6`, toți actorii și toți gardienii. |
| [`backend/tests/integration/sta-order-transitions.test.js`](../../backend/tests/integration/sta-order-transitions.test.js) | 5 scenarii complete de integrare HTTP + SQLite pe `POST /api/orders/:id/transition`. |

---

## 2. Ordinea de evaluare și maparea codurilor HTTP

Pentru fiecare cerere către `POST /api/orders/:id/transition`:
1. **Validare payload / parametri (`Zod`):** `toState` invalid sau `id` non-numeric -> `400 VALIDATION_ERROR`.
2. **Existență resursă:** comanda inexistentă -> `404 ORDER_NOT_FOUND`.
3. **Izolare pe proprietar (`canActorAccessOrder`):** `SELLER B` pe comanda lui `SELLER A` sau `CUSTOMER 2` pe comanda lui `CUSTOMER 1` -> `403 FORBIDDEN_TRANSITION_ACTOR` *(verificat înaintea idempotenței și a stării curente pentru a preveni sondarea stării comenzilor altora)*.
4. **Idempotență (`Idempotency-Key`):** dacă în `OrderStateTransition` există deja `(orderId, requestKey, toState)` -> `200 OK` cu `{ order, idempotent: true }`, fără re-executarea efectelor secundare.
5. **Auto-tranziție (fără cheie idempotentă):** `fromState === toState` -> `409 ALREADY_IN_STATE`.
6. **Graf de tranziții (`TRANSITIONS[from][to]`):** tranziție nepermisă sau ieșire din stare terminală (`DELIVERED`/`CANCELLED`) -> `409 INVALID_STATE_TRANSITION` cu `{ from, to, allowedNextStates }`.
7. **Autorizare rol pentru tranziție:** actor proprietar dar fără permisiune pe acea muchie (ex. `CUSTOMER` la `CONFIRMED -> PACKED`, `SELLER` la `SHIPPED -> DELIVERED`) -> `403 FORBIDDEN_TRANSITION_ACTOR`.
8. **Precondiții (Guards):** gardă neîndeplinită (ex. `externalShipmentId === null` la `PACKED -> SHIPPED`) -> `422 TRANSITION_PRECONDITION_FAILED`.
9. **Aplicare atomică în tranzacție Sequelize:** update condiționat pe `Order`, restaurare atomică a stocului la `CANCELLED`, inserare în `OrderStateTransition` -> `200 OK` cu `{ order, idempotent: false }`.

---

## 3. Comenzi de reproducere

Rularea exclusivă a testelor `STA`:
```bash
npm --workspace=backend exec vitest run tests/unit/orderStateMachine.test.js tests/integration/sta-order-transitions.test.js
```

Rularea întregii suite backend:
```bash
npm test
```

---

## 4. Matricea scenariilor verificate (dovezi observate)

| # | Scenariu verificat | Tip test | Rezultat așteptat & observat | Status |
| :---: | :--- | :--- | :--- | :---: |
| 1 | Toate cele 6 tranziții valide cu fiecare rol autorizat (`SELLER`, `CUSTOMER`, `EXTERNAL_SYSTEM`, `ADMIN`) | Unitar (15 cazuri) | `ok: true`, `sideEffects` exacte (`RESTORE_STOCK` doar la `-> CANCELLED`) | PASS |
| 2 | Matricea completă `6 x 6` de tranziții ilegale (24 perechi nepermise + 6 auto-tranziții) | Unitar (30 cazuri) | `409 INVALID_STATE_TRANSITION` (cu `allowedNextStates`) / `409 ALREADY_IN_STATE` | PASS |
| 3 | Actori neautorizați pe muchii valide și izolare cross-seller / cross-customer | Unitar (9 cazuri) | `403 FORBIDDEN_TRANSITION_ACTOR` | PASS |
| 4 | Gardieni neîndepliniți (`HAS_ORDER_ITEMS`, `STOCK_NOT_RESTORED`, `HAS_EXTERNAL_SHIPMENT_ID`) | Unitar (4 cazuri) | `422 TRANSITION_PRECONDITION_FAILED` cu numele gărzii în `details` | PASS |
| 5 | Stări necunoscute și helper `getAllowedTransitionsForActor` | Unitar (3 cazuri) | `400 INVALID_TARGET_STATE` / `INVALID_CURRENT_STATE` și listă corectă de tranziții permise | PASS |
| 6 | Flux complet HTTP `CREATED -> CONFIRMED -> PACKED -> SHIPPED -> DELIVERED` | Integrare HTTP + SQLite | `200 OK` la fiecare pas valid; `422` înainte de `externalShipmentId`; `403` pentru `SELLER` la `DELIVERED`; exact `5` înregistrări ordonate în `OrderStateTransition` | PASS |
| 7 | Tranziții ilegale HTTP (`CREATED->DELIVERED`, `SHIPPED->CANCELLED`, `DELIVERED->CANCELLED`) | Integrare HTTP + SQLite | `409 INVALID_STATE_TRANSITION`; starea în DB rămâne neschimbată; `0` intrări noi în audit | PASS |
| 8 | Izolare actori & cross-owner HTTP (`CUSTOMER`, `SELLER B`, `CUSTOMER 2`) | Integrare HTTP + SQLite | `403 FORBIDDEN_TRANSITION_ACTOR` în toate cele 4 sub-scenarii | PASS |
| 9 | Anulare din `CONFIRMED` + restaurare atomică stoc + apel repetat cu și fără `Idempotency-Key` + blocare `CANCELLED -> CONFIRMED` | Integrare HTTP + SQLite | Stoc `10 -> 7 -> 10`; replay cu aceeași cheie -> `200 { idempotent: true }`, stoc rămâne `10`; apel fără cheie -> `409 ALREADY_IN_STATE`, stoc rămâne `10`; ieșire din `CANCELLED` -> `409`; exact `3` intrări de audit | PASS |
| 10 | Absență endpoint arbitrar `PUT /api/orders/:id`, payload invalid `toState`, comandă inexistentă | Integrare HTTP + SQLite | `404 NOT_FOUND`, `400 VALIDATION_ERROR`, `404 ORDER_NOT_FOUND` | PASS |

### Rezumat execuție Vitest (observat)
```text
 ✓ tests/unit/orderStateMachine.test.js (61 tests) 9ms
 ✓ tests/integration/sta-order-transitions.test.js (5 tests) 1643ms

 Test Files  5 passed (5)
      Tests  104 passed (104)
```
