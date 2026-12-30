const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(
  /\/$/,
  '',
);
const TOKEN_KEY = 'marketplace.accessToken';
export const SESSION_EVENT = 'marketplace:session';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}
export class ApiError extends Error {
  constructor(message, status = 0, code = 'NETWORK_ERROR', details = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export async function api(
  path,
  { body, auth = true, headers, ...options } = {},
) {
  const token = auth ? getToken() : null;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(
      'Nu putem contacta serverul. Verifică conexiunea și încearcă din nou.',
    );
  }
  const payload = await response.json().catch(() => null);
  if (response.status === 401 && token && getToken() === token) {
    setToken(null);
    window.dispatchEvent(new Event(SESSION_EVENT));
  }
  if (!response.ok)
    throw new ApiError(
      payload?.error?.message || 'Cererea nu a putut fi procesată.',
      response.status,
      payload?.error?.code,
      payload?.error?.details || [],
    );
  if (!payload)
    throw new ApiError(
      'Serverul a trimis un răspuns neașteptat.',
      response.status,
      'INVALID_RESPONSE',
    );
  return payload;
}
export const requestKey = () => crypto.randomUUID();
