# Interfața clientului — pasul 9

Implementare JavaScript ESM cu React, React Router, Vite și `fetch`, conectată la API-ul existent. Nu modifică regulile backend. Dashboard-ul vânzătorului și panoul simulatorului rămân pentru pasul 10.

## Organizare

| Fișier/director | Responsabilitate |
| --- | --- |
| `frontend/src/App.jsx` | Rute publice și rute rezervate clienților |
| `api/client.js` | JSON, token Bearer, erori structurate, invalidare sesiune la 401 |
| `context/AuthContext.jsx` | Login/register, restaurare prin `/auth/me`, logout și sincronizare între taburi |
| `context/CartContext.jsx` | Numărul de produse din antet, actualizat după operații |
| `hooks/useResource.js` | Citiri anulabile și protecție împotriva răspunsurilor întârziate după navigare |
| `components/` | Layout, protejarea rutelor, stări de încărcare/eroare/gol, paginare și etichete de stare |
| `pages/` | Autentificare, catalog, produs, coș/checkout, listă/detalii comenzi și confirmare checkout |

## Rute și comportament

- Publice: `/catalog`, `/products/:id`, `/login`, `/register`. `/` redirecționează spre catalog; rutele necunoscute au o pagină de recuperare.
- Pentru `CUSTOMER`: `/cart`, `/orders`, `/orders/:id`, `/checkout/success`. Fără sesiune se revine la login, apoi la destinația solicitată. Alte roluri primesc o explicație; backend-ul verifică în continuare permisiunile și ownership-ul.
- Catalogul păstrează căutarea, categoria, intervalul de preț, disponibilitatea, sortarea și pagina în URL. Schimbarea filtrelor sau sortării resetează pagina. Prețurile în lei se convertesc în bani fără înmulțiri fracționare.
- Produsele fără stoc sau inactive nu pot fi adăugate în coș. Cantitățile se validează și pe server; adăugarea în coș nu rezervă stocul.
- Coșul afișează produsele indisponibile și nu permite checkout până la corectarea lor. O cantitate editată trebuie salvată înainte de checkout.
- Checkout-ul salvează în `sessionStorage` o cheie aleatorie și adresa, înainte de cerere. După o eroare de transport/5xx, reîncercarea (inclusiv după remontare/refresh) folosește aceeași cheie și același payload. Un răspuns 4xx definitiv permite corectarea datelor; succesul șterge încercarea și afișează comenzile create.
- Cheia încercării este separată per client. Lista și detaliile comenzilor se încarcă din API; confirmarea checkout-ului primește rezultatul prin starea navigării React Router. Datele încercării dispar la închiderea tabului; recuperarea unei comenzi după închiderea tabului se face din „Comenzile mele”.
- Anularea este oferită doar din `CREATED`/`CONFIRMED`, cere confirmare și trimite un `Idempotency-Key`. Istoricul afișează starea, momentul, actorul și motivul primite de la backend. Reîmprospătarea este manuală.

Sesiunea folosește `localStorage` conform specificației proiectului. Tokenul este verificat la încărcare prin API, eliminat la logout/401 și nu apare în URL. Autorizația efectivă rămâne pe server. Logout-ul nu șterge coșul persistent din baza de date.

## Verificări reproductibile

Din rădăcina repository-ului:

```sh
npm ci
npm run test:frontend
npm run build:frontend
npm test
npm run coverage
```

Cele 17 teste React folosesc Vitest, Testing Library și jsdom cu răspunsuri HTTP simulate. Verifică autentificarea, înregistrarea, protejarea rutelor, logout-ul, filtrarea și conversia prețurilor, restaurarea categoriei după încărcarea asincronă, paginarea, coșul, erorile, retry după un răspuns de checkout pierdut și anularea. Nu înlocuiesc testele API + SQLite și nici testul E2E Playwright planificat în pasul 11.

Verificare manuală efectuată în Chrome cu API real și o bază SQLite temporară populată cu seed: login invalid și valid, căutare produse, detalii, adăugare în coș, modificare cantitate și total, checkout, confirmare, detalii/istoric comandă, anulare, persistența sesiunii după refresh și logout. Nu s-au folosit plăți sau date personale reale.

Layout-ul include grile adaptive, navigare care se rearanjează, formulare etichetate, focus vizibil, link pentru sărit la conținut și respectarea preferinței de mișcare redusă. Produsele au ilustrații decorative locale deoarece modelul nu conține imagini de produs. Configurarea Vite citește `.env` din rădăcină.

Verificarea suplimentară a fost efectuată în Chrome cu ecran emulat de 400 × 844 px: autentificare/înregistrare, catalog și filtre, detalii produs, coș, checkout și confirmare, lista comenzilor, stări goale și blocarea coșului pentru rolul SELLER. Un cont nou a plasat un coș cu doi vânzători, rezultând două comenzi distincte și golirea coșului. Accesul noului client la comanda altui client a fost respins cu 403. Consola nu a arătat excepții JavaScript în fluxul reușit; răspunsul 403 a apărut pentru accesul interzis verificat intenționat. Emularea nu înlocuiește testarea pe un dispozitiv fizic.

A fost corectată și o problemă de navigare la logout din pagini protejate: actualizarea sesiunii și navigarea spre catalog folosesc aceeași tranziție React, evitând redirecționarea intermediară la login cu destinația contului anterior. Testul de regresie și verificarea în browser confirmă revenirea în catalog.
