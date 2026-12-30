import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import { setToken } from '../src/api/client';
import { ronToCents } from '../src/pages/Catalog';

const customer = {
  id: 12,
  name: 'Ana Test',
  email: 'ana@test.local',
  role: 'CUSTOMER',
};
const product = {
  id: 1,
  title: 'Căști de test',
  description: 'Descriere produs de test',
  sellerId: 2,
  categoryId: 1,
  priceCents: 15990,
  stock: 5,
  isActive: true,
  category: { id: 1, name: 'Electronice' },
  seller: { id: 2, name: 'Magazin Test' },
};
const order = {
  id: 7,
  sellerId: 2,
  customerId: 12,
  seller: product.seller,
  status: 'CREATED',
  totalCents: 15990,
  shippingAddress: 'Strada Exemplu 10',
  createdAt: '2026-12-01T10:00:00Z',
  items: [
    {
      id: 1,
      productId: 1,
      productTitleSnapshot: product.title,
      unitPriceCents: 15990,
      quantity: 1,
    },
  ],
  transitions: [
    {
      id: 1,
      fromState: null,
      toState: 'CREATED',
      actorRole: 'CUSTOMER',
      createdAt: '2026-12-01T10:00:00Z',
      reason: 'Comandă plasată',
    },
  ],
};
const cart = {
  items: [{ id: 1, productId: 1, quantity: 1, product, lineTotalCents: 15990 }],
  summary: { totalQuantity: 1, itemCount: 1, subtotalCents: 15990 },
};
const response = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
let fetchMock, user, overrides;
function renderPage(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}
function callsFor(path) {
  return fetchMock.mock.calls.filter(
    ([url]) => url.split('?')[0] === `/api${path}`,
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  user = customer;
  overrides = {};
  vi.stubGlobal('scrollTo', vi.fn());
  fetchMock = vi.fn(async (url, options = {}) => {
    const parsed = new URL(url, 'http://localhost');
    const path = parsed.pathname.replace(/^\/api/, '');
    const method = options.method || 'GET';
    if (overrides[`${method} ${path}`])
      return overrides[`${method} ${path}`](options);
    if (path === '/auth/me') return response({ user });
    if (path === '/auth/login' || path === '/auth/register')
      return response({ user, token: 'valid-demo-token' });
    if (path === '/categories') return response({ data: [product.category] });
    if (path === '/products')
      return response({
        data: [product],
        meta: {
          total: 25,
          page: Number(parsed.searchParams.get('page') || 1),
          limit: 12,
          totalPages: 3,
        },
      });
    if (path === '/products/1') return response({ product });
    if (path === '/cart') return response(cart);
    if (path === '/cart/items') return response({ cart });
    if (path === '/orders/checkout')
      return response({ orders: [order], idempotent: false }, 201);
    if (path === '/orders/7') return response({ order });
    if (path === '/orders')
      return response({
        data: [order],
        meta: { page: 1, total: 1, totalPages: 1 },
      });
    throw new Error(`Unexpected API request: ${method} ${path}`);
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Autentificare și acces', () => {
  it('protects customer routes and returns to the requested page after login', async () => {
    const ui = userEvent.setup();
    renderPage('/cart');
    await ui.type(await screen.findByLabelText('Email'), customer.email);
    await ui.type(screen.getByLabelText('Parolă'), 'Customer123!');
    await ui.click(screen.getByRole('button', { name: 'Intră în cont' }));
    await screen.findByRole('heading', { name: /^Coșul tău/ });
    expect(localStorage.getItem('marketplace.accessToken')).toBe(
      'valid-demo-token',
    );
  });

  it('shows invalid credentials without granting access', async () => {
    overrides['POST /auth/login'] = () =>
      response(
        { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid' } },
        401,
      );
    const ui = userEvent.setup();
    renderPage('/login');
    await ui.type(await screen.findByLabelText('Email'), customer.email);
    await ui.type(screen.getByLabelText('Parolă'), 'Wrong123!');
    await ui.click(screen.getByRole('button', { name: 'Intră în cont' }));
    await screen.findByText('Adresa de email sau parola este incorectă.');
    expect(localStorage.getItem('marketplace.accessToken')).toBeNull();
  });

  it('registers a customer with the selected role and no admin option', async () => {
    const ui = userEvent.setup();
    renderPage('/register');
    await ui.type(await screen.findByLabelText('Nume'), customer.name);
    await ui.type(screen.getByLabelText('Email'), customer.email);
    await ui.type(screen.getByLabelText('Parolă'), 'Customer123!');
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    await ui.click(screen.getByRole('button', { name: 'Creează contul' }));
    await screen.findByRole('heading', { name: /^Explorează catalogul/ });
    expect(JSON.parse(callsFor('/auth/register')[0][1].body).role).toBe(
      'CUSTOMER',
    );
  });

  it('restores a session and prevents sellers from fetching the customer cart', async () => {
    user = { ...customer, role: 'SELLER' };
    setToken('seller-token');
    renderPage('/cart');
    await screen.findByRole('heading', {
      name: 'Această pagină este pentru clienți',
    });
    expect(callsFor('/cart')).toHaveLength(0);
  });

  it('clears the session and goes to the catalog when logging out of an order', async () => {
    setToken('token');
    const ui = userEvent.setup();
    renderPage('/orders/7');
    await screen.findByRole('heading', { name: 'Comanda #7' });
    await ui.click(screen.getByRole('button', { name: 'Ieșire' }));
    expect(localStorage.getItem('marketplace.accessToken')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Comanda #7' })).toBeNull();
    await screen.findByRole('heading', { name: /^Explorează catalogul/ });
    expect(screen.queryByRole('heading', { name: 'Bine ai revenit.' })).toBeNull();
  });
});

describe('Catalog și coș', () => {
  it('restores a category from the URL after its options arrive asynchronously', async () => {
    let finish;
    overrides['GET /categories'] = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    renderPage('/catalog?categoryId=1');
    await screen.findByRole('heading', { name: product.title });
    await act(async () => {
      finish(response({ data: [product.category] }));
    });
    expect(screen.getByLabelText('Categorie').value).toBe('1');
  });
  it('uses exact cents, keeps filters while paging, and resets the page when sorting', async () => {
    expect(ronToCents('19,99')).toBe(1999);
    expect(ronToCents('1.001')).toBeNull();
    expect(ronToCents('-1')).toBeNull();
    const ui = userEvent.setup();
    renderPage('/catalog');
    await screen.findByRole('heading', { name: 'Căști de test' });
    await ui.type(screen.getByLabelText('Caută un produs'), 'Căști');
    await ui.type(screen.getByLabelText('Preț minim'), '19,99');
    await ui.selectOptions(screen.getByLabelText('Disponibilitate'), 'true');
    await ui.click(screen.getByRole('button', { name: 'Aplică filtrele' }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) =>
            url.includes('minPrice=1999') && url.includes('inStock=true'),
        ),
      ).toBe(true),
    );
    await ui.click(await screen.findByRole('button', { name: 'Înainte' }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) => url.includes('page=2') && url.includes('minPrice=1999'),
        ),
      ).toBe(true),
    );
    await ui.selectOptions(
      screen.getByLabelText('Sortează după'),
      'priceCents:asc',
    );
    await waitFor(() =>
      expect(callsFor('/products').at(-1)[0]).toContain('sortBy=priceCents'),
    );
    expect(callsFor('/products').at(-1)[0]).not.toContain('page=2');
  });

  it('adds a product and prevents checkout with unsaved quantity edits', async () => {
    setToken('token');
    const ui = userEvent.setup();
    renderPage('/products/1');
    await ui.click(
      await screen.findByRole('button', { name: 'Adaugă în coș' }),
    );
    await ui.click(await screen.findByRole('link', { name: 'Vezi coșul →' }));
    const input = await screen.findByRole('spinbutton');
    await ui.clear(input);
    await ui.type(input, '2');
    expect(
      screen.getByRole('button', { name: 'Plasează comanda' }).disabled,
    ).toBe(true);
    expect(JSON.parse(callsFor('/cart/items')[0][1].body)).toEqual({
      productId: 1,
      quantity: 1,
    });
  });

  it('shows empty and failed catalog states with a retry', async () => {
    overrides['GET /products'] = () =>
      response({ error: { message: 'Catalog indisponibil' } }, 503);
    const ui = userEvent.setup();
    renderPage('/catalog');
    await screen.findByText('Catalog indisponibil');
    overrides['GET /products'] = () =>
      response({ data: [], meta: { total: 0, totalPages: 0, page: 1 } });
    await ui.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    await screen.findByRole('heading', { name: 'Nicio potrivire deocamdată.' });
  });
});

describe('Checkout și comenzi', () => {
  it('keeps the checkout payload and key across a lost response and page remount', async () => {
    setToken('token');
    let first = true;
    overrides['POST /orders/checkout'] = () => {
      if (first) {
        first = false;
        throw new TypeError('Connection lost after commit');
      }
      return response({ orders: [order], idempotent: true });
    };
    const ui = userEvent.setup();
    const view = renderPage('/cart');
    await ui.type(
      await screen.findByLabelText('Adresă de livrare'),
      'Strada Exemplu 10',
    );
    await ui.click(screen.getByRole('button', { name: 'Plasează comanda' }));
    await screen.findByRole('button', { name: 'Verifică și reîncearcă' });
    expect(screen.getByLabelText('Adresă de livrare').readOnly).toBe(true);
    const original = callsFor('/orders/checkout')[0][1];
    view.unmount();
    renderPage('/cart');
    await ui.click(
      await screen.findByRole('button', { name: 'Verifică și reîncearcă' }),
    );
    await screen.findByRole('heading', { name: 'Comanda ta a fost plasată.' });
    const retry = callsFor('/orders/checkout')[1][1];
    expect(retry.headers['Idempotency-Key']).toBe(
      original.headers['Idempotency-Key'],
    );
    expect(retry.body).toBe(original.body);
    expect(sessionStorage.getItem('marketplace.checkout.12')).toBeNull();
  });

  it('allows correcting the cart after a definite stock rejection', async () => {
    setToken('token');
    overrides['POST /orders/checkout'] = () =>
      response(
        { error: { code: 'INSUFFICIENT_STOCK', message: 'No stock' } },
        409,
      );
    const ui = userEvent.setup();
    renderPage('/cart');
    await ui.type(
      await screen.findByLabelText('Adresă de livrare'),
      'Strada Exemplu 10',
    );
    await ui.click(screen.getByRole('button', { name: 'Plasează comanda' }));
    await screen.findByText(/Stoc insuficient/);
    await waitFor(() =>
      expect(screen.getByLabelText('Adresă de livrare').readOnly).toBe(false),
    );
    expect(sessionStorage.getItem('marketplace.checkout.12')).toBeNull();
  });

  it('confirms cancellation, renders its audit entry and removes the cancellation action', async () => {
    setToken('token');
    let cancelled = false;
    overrides['POST /orders/7/transition'] = () => {
      cancelled = true;
      return response({ order, idempotent: false });
    };
    overrides['GET /orders/7'] = () =>
      response({
        order: cancelled
          ? {
              ...order,
              status: 'CANCELLED',
              transitions: [
                ...order.transitions,
                {
                  id: 2,
                  toState: 'CANCELLED',
                  actorRole: 'CUSTOMER',
                  createdAt: order.createdAt,
                  reason: 'Anulată de client',
                },
              ],
            }
          : order,
      });
    const ui = userEvent.setup();
    renderPage('/orders/7');
    await ui.click(
      await screen.findByRole('button', { name: 'Anulează comanda' }),
    );
    expect(callsFor('/orders/7/transition')).toHaveLength(0);
    await ui.click(
      screen.getByRole('button', { name: 'Da, anulează comanda' }),
    );
    await screen.findByText('Anulată de client');
    expect(
      screen.queryByRole('button', { name: 'Anulează comanda' }),
    ).toBeNull();
    expect(
      callsFor('/orders/7/transition')[0][1].headers['Idempotency-Key'],
    ).toBeTruthy();
  });

  it('does not offer cancellation for packed orders', async () => {
    setToken('token');
    overrides['GET /orders/7'] = () =>
      response({ order: { ...order, status: 'PACKED' } });
    renderPage('/orders/7');
    await screen.findByRole('heading', { name: 'Comanda #7' });
    expect(
      screen.queryByRole('button', { name: 'Anulează comanda' }),
    ).toBeNull();
  });
});
