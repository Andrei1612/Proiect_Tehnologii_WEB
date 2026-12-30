# Testarea backend-ului și raportul de acoperire M2

> **Proiect:** Marketplace și gestiunea comenzilor (Tema 6 | Pachete: `STA` + `EXT`)  
> **Etapa M2** include testele unitare și de integrare. Testarea E2E este planificată pentru pasul 11.
> **Instrumente:** `vitest`, `@vitest/coverage-v8`, `supertest` (backend), `playwright` (E2E)

---

## 1. Strategia de testare (Piramida testelor)

Primele două niveluri rulează local prin Vitest. Al treilea va verifica fluxul prin browser în M3.

| Nivel | Instrumente | Mediu | Obiectiv | Etapa de implementare |
| :--- | :--- | :--- | :--- | :--- |
| **1. Teste unitare** | Vitest | Izolat în memorie (fără DB/HTTP) | Verificarea logicii de business din `orderStateMachine.js` (`STA`), politica de retry/backoff/jitter și clasificarea erorilor din `deliveryClient.js` (`EXT`). | Pașii 6–7 |
| **2. Teste de integrare (API + DB)** | Vitest + Supertest | Express app + SQLite de test (`NODE_ENV=test`, DB izolată + `PRAGMA foreign_keys = ON`) + instanță locală `simulator` pe port efemer | Verificarea contractului REST, persistenței Sequelize, constrângerilor SQL, autentificării/RBAC/ownership, testelor negative, checkout-ului atomic/idempotent și scenariilor deterministe `STA` și `EXT`. | Pașii 3–7 |
| **3. Teste End-to-End (E2E)** | Playwright | Browser Chromium + Backend + Simulator + Frontend SPA pornite local | Validarea cel puțin unui flux complet cap-coadă din perspectiva utilizatorilor reali (`CUSTOMER` -> `SELLER` -> `SIMULATOR` -> `CUSTOMER`). | Pasul 11 |

---

## 2. Matricea de acoperire a cerințelor și invariantelor

| Zonă / Cerință | Scenarii de test planificate | Tip test | Pas țintă |
| :--- | :--- | :--- | :---: |
| **Constrângeri DB (I1, I4)** | Respingere `Product.stock < 0`, `Product.priceCents <= 0`, `ExternalCallbackLog.eventId` duplicat, încălcare FK (`PRAGMA foreign_keys = ON`). | Integrare DB | Pasul 3 |
| **Auth & Securitate negativă (I5)** | Register/login valid; parolă greșită (`401`); token lipsă/expirat/invalid (`401`); acces rol neautorizat (`403`); validare payload invalid (`400`); absența `passwordHash` în toate răspunsurile. | Integrare API | Pasul 4 |
| **Catalog, Filtrare & Paginare** | Căutare text, filtrare `categoryId`, `sellerId`, `minPrice`/`maxPrice`, `inStock`, ordonare `asc`/`desc`, paginare (`page`, `limit`, `totalPages`). | Integrare API | Pasul 5 |
| **Ownership Produse & Comenzi (I5)** | `SELLER B` primește `403` la `PATCH/DELETE` pe produsul lui `SELLER A`; `CUSTOMER 2` și `SELLER B` primesc `403` la `GET /api/orders/:id` pentru comenzile altora. | Integrare API | Pasul 5 |
| **Checkout atomic & Idempotență (I1, I3)** | Grupare multi-seller în comenzi distincte; scădere atomică stoc; rollback complet la stoc insuficient (`409`); retrimitere cu același `Idempotency-Key` fără dublare comandă/stoc. | Integrare API | Pasul 5 |
| **Pachet `STA` — Mașină de stări (I2, I3)** | Toate cele 6 tranziții valide; toate tranzițiile ilegale (`409`); actori neautorizați/cross-seller (`403`); guards neîndepliniți (`422`); audit `OrderStateTransition`; anulare duplicată (stoc restaurat o singură dată). | Unitar + Integrare API | Pasul 6 |
| **Pachet `EXT` — Client rezilient & Webhook (I4)** | (1) `500` persistent -> retry limitat + `FAILED_PERMANENT`; (2) `429` + `Retry-After` + `FAIL_FIRST_N=2` -> recuperare; (3) `TIMEOUT` -> `AbortController`; (4) `400` -> 0 retry-uri; (5) 3 callback-uri duplicate secvențiale + 5 concurente -> 1 singură tranziție; (6) HMAC invalid -> `401`. | Unitar + Integrare API | Pasul 7 |
| **Flux complet UI (E2E)** | Login client -> filtrare catalog -> adăugare coș -> checkout -> login vânzător -> confirmare/împachetare/dispatch -> webhook livrare din simulator -> verificare `DELIVERED` în UI client. | E2E Playwright | Pasul 11 |

---

## 3. Politica de acoperire a codului (Code Coverage)

### 3.1 Praguri obligatorii pe codul backend scris în proiect
Configurate în `backend/vitest.config.js` folosind `@vitest/coverage-v8`:
- **Statement coverage:** `>= 70%`
- **Branch coverage:** `>= 60%`

### 3.2 Excluderi justificate din raportul de coverage

| Pattern exclus | Justificare |
| :--- | :--- |
| `node_modules/**` | Dependențe terțe, nu reprezintă cod scris în proiect. |
| `src/server.js` | Punct de intrare minimal (`app.listen`), testat prin pornirea aplicației; aplicația Express este testată prin `src/app.js`. |
| `src/scripts/seed.js` | Script CLI de populare inițială a bazei de date, verificat separat în `db-constraints.test.js`. |
| `vitest.config.js` | Fișier de configurare al runner-ului de teste. |
| `tests/**` | Codul testelor și helper-ele de test nu intră în calculul acoperirii codului de producție. |

---

## 4. Rezultatele pasului 8

După instalarea dependențelor cu `npm ci` în rădăcina proiectului, rulează:

```sh
cd backend
npm test
npm run coverage
```

La 16 decembrie 2026, ambele comenzi au trecut pe Windows cu Node.js 26.14.0, Vitest 4.1.12 și providerul V8 4.1.12. Fiecare rulare a executat **122 de teste în 7 fișiere**, fără eșecuri. Suita existentă a depășit pragurile la prima măsurare.

| Metrică | Acoperite / total | Rezultat | Prag global |
| --- | ---: | ---: | ---: |
| Instrucțiuni (statements) | 749 / 844 | 88,74% | ≥ 70% |
| Ramuri (branches) | 479 / 616 | 77,75% | ≥ 60% |
| Funcții | 139 / 152 | 91,44% | Informativ |
| Linii | 732 / 819 | 89,37% | Informativ |

Configurația include `src/**/*.js` din backend, inclusiv fișierele neimportate de teste. Raportul conține 41 dintre cele 43 de fișiere sursă. Doar serverul de pornire și scriptul de seed sunt excluse din acest director. Simulatorul participă la testele EXT, iar codul său se află în afara domeniului măsurat.

Vitest aplică pragurile pe totalul backend-ului și returnează un cod de eroare dacă oricare prag este ratat. Pentru detalii, deschide local `backend/coverage/index.html`. Totalurile și rezultatele pe fișier sunt disponibile în `backend/coverage/coverage-summary.json`. Git ignoră aceste rapoarte regenerabile.

## 5. Funcționalități insuficient testate și riscuri asociate

137 de ramuri au rămas neexecutate. Tabelul indică exemple din raport și limite ale mediului de test.

| Zonă | Lacună observată | Risc și verificare recomandată |
| --- | --- | --- |
| Coș și detaliu produs | Testele nu execută `fetchCart` din `cartController.js` și `getProduct` din `productController.js`. | O schimbare a formatului JSON poate afecta interfața. Verifică prin HTTP coșul gol și populat, un produs activ și un ID inexistent. |
| Erori de persistență | `errorHandler.js` are 44,82% acoperire pe ramuri. Lipsesc cazurile Sequelize de unicitate, validare și cheie externă. | O încălcare a unei constrângeri poate ajunge la client cu un cod HTTP greșit. Verifică răspunsurile 409 și 400 și câmpurile expuse. |
| Curier | `deliveryClient.js` are 84,48% pe ramuri. Lipsesc răspunsurile de succes cu date incomplete și unele erori de transport. | Testează un răspuns 201 fără identificator și o conexiune întreruptă. Verifică jurnalul și menținerea comenzii în PACKED. |
| Scrieri simultane | SQLite în memorie și callback-urile concurente din EXT nu reproduc competiția între procese pe un fișier SQLite. | Două checkout-uri pentru ultima unitate pot provoca blocări temporare. Verifică stocul, numărul comenzilor și răspunsurile la SQLITE_BUSY pe o bază de test pe disc. |

Testul E2E automatizat în browser și comportamentul sub sarcină rămân de verificat în pasul 11. Rezultatele M2 descriu exclusiv backend-ul.

## 6. Verificări frontend — pasul 9

`npm run test:frontend` rulează 17 teste în 2 fișiere cu Vitest + Testing Library + jsdom. Verifică sesiunea, permisiunile în UI, filtrele, coșul, erorile și reîncercarea idempotentă a checkout-ului după pierderea răspunsului și remontarea paginii. Răspunsurile HTTP sunt simulate în aceste teste. `npm run build:frontend` verifică build-ul SPA.

Fluxul clientului a fost verificat și manual în Chrome împotriva API-ului real, pe o bază temporară cu seed. Detalii și limite: [frontend.md](./frontend.md). Testul E2E automatizat Playwright și măsurătorile sub sarcină rămân în pasul 11. Suita backend rămâne la 122 de teste, cu 88,74% statements și 77,75% branches la reverificarea din pasul 9.
