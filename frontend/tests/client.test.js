import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, getToken, setToken, SESSION_EVENT } from '../src/api/client';

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('Client HTTP', () => {
  it('sends JSON and the current bearer token only on authenticated requests', async () => {
    setToken('demo-token');
    const fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    }));
    vi.stubGlobal('fetch', fetch);
    await api('/cart/items', {
      method: 'POST',
      body: { productId: 1, quantity: 2 },
    });
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe(
      'Bearer demo-token',
    );
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      productId: 1,
      quantity: 2,
    });
    await api('/products', { auth: false });
    expect(fetch.mock.calls[1][1].headers.Authorization).toBeUndefined();
  });

  it('clears an expired session and keeps structured validation details', async () => {
    setToken('expired');
    const listener = vi.fn();
    window.addEventListener(SESSION_EVENT, listener);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({
          error: { code: 'TOKEN_EXPIRED', message: 'Expired', details: [] },
        }),
      })),
    );
    await expect(api('/orders')).rejects.toMatchObject({
      status: 401,
      code: 'TOKEN_EXPIRED',
    });
    expect(getToken()).toBeNull();
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener(SESSION_EVENT, listener);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid',
            details: [{ field: 'name', message: 'Required' }],
          },
        }),
      })),
    );
    await expect(api('/auth/register', { auth: false })).rejects.toMatchObject({
      details: [{ field: 'name', message: 'Required' }],
    });
  });

  it('does not expire a newer session when an older request returns 401', async () => {
    setToken('old');
    let finish;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      ),
    );
    const pending = api('/cart');
    setToken('new');
    finish({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: 'Expired' } }),
    });
    await expect(pending).rejects.toMatchObject({ status: 401 });
    expect(getToken()).toBe('new');
  });

  it('distinguishes aborted requests from connection failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('Aborted', 'AbortError');
      }),
    );
    await expect(api('/products')).rejects.toMatchObject({
      name: 'AbortError',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await expect(api('/products')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });
});
