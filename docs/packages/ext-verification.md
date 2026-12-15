# Verificarea integrării cu serviciul de livrare (EXT)

Din rădăcina proiectului, după instalarea dependențelor, rulează:

```sh
npm exec --workspace marketplace-backend -- vitest run delivery
```

Rezultat local pe Windows, Node.js 26.14.0 și Vitest 4.1.12 — 18 teste trecute în 2,50 s. Suita completă backend a trecut toate cele 122 de teste din 7 fișiere.

[Politica de retry](../../backend/tests/unit/deliveryClient.test.js) verifică întârzierile și tipurile de erori. [Testele de integrare](../../backend/tests/integration/ext-delivery.test.js) pornesc API-ul și simulatorul pe porturi locale alocate dinamic, cu SQLite în memorie și secret temporar. Testele înregistrează întârzierile solicitate în loc să aștepte între încercări. Cererile HTTP și întreruperea lor la timeout sunt reale.

| Scenariu | Rezultat verificat |
| --- | --- |
| 500 persistent | 4 încercări în jurnal, 502, FAILED_PERMANENT și PACKED. Reluarea manuală folosește aceeași cheie. |
| 429 de două ori | Două pauze solicitate de 1000 ms, apoi 201 la încercarea 3 și ID de expediere salvat. |
| Răspuns întârziat 2000 ms | Timeout configurat la 150 ms, 4 întreruperi înaintea răspunsului, 504 și comanda rămâne PACKED. |
| 400 permanent | O singură încercare, zero reluări, 502 către solicitant. |
| 3 copii secvențiale și 5 concurente | Un eveniment aplicat, 7 duplicate ignorate, o singură trecere în SHIPPED. Alte 5 copii concurente ale unui eveniment nou produc o singură livrare. Stocul rămâne 10. |
| Semnătură lipsă sau incorectă | 401 înainte de validarea datelor. Un corp semnat cu câmpuri lipsă primește 400. |

## Demonstrație locală

1. Setează `WEBHOOK_SECRET` în `.env` și pornește serviciile. Folosește simulatorul numai local. Rutele de control și declanșare a evenimentelor sunt destinate demonstrației și nu cer autentificare.
2. Pentru două erori temporare, trimite la simulator `POST /_control/faults` cu JSON `{"mode":"FAIL_FIRST_N","failFirstN":2,"statusCode":429}`. Alte moduri sunt `SERVER_ERROR_500`, `RATE_LIMIT_429`, `BAD_REQUEST_400` și `TIMEOUT` cu `delayMs`. `POST /_control/reset` elimină erorile și resetează contoarele.
3. Cu tokenul vânzătorului comenzii sau al administratorului, trimite la backend `POST /api/orders/:id/dispatch` pentru o comandă PACKED. Verifică `order.externalShipmentId` și `order.externalCallLogs`. Acceptarea la curier setează `externalSyncStatus` la DISPATCHED.
4. Folosește ID-ul primit în `POST /shipments/:shipmentId/trigger-callback` la simulator, cu `{"eventType":"SHIPMENT_DISPATCHED","duplicateCount":5,"concurrent":true}`. Verifică lista `results` și istoricul prin `GET /api/orders/:id`. Repetă cu `SHIPMENT_DELIVERED` pentru livrare. Simulatorul generează un eventId nou dacă nu îl specifici.
5. Pentru o tranziție ilegală, trimite evenimentul de livrare înainte de cel de expediere pe o altă comandă PACKED asociată curierului. Webhook-ul răspunde cu 409 și persistă IGNORED_ILLEGAL_STATE. Pentru o nouă încercare după expediere folosește un eventId nou.

Simulatorul păstrează expedierile în memorie până la oprire. Backend-ul păstrează istoricul în SQLite. Pentru detalii vezi [ADR 002](../adr/002-ext-resilient-integration.md).
