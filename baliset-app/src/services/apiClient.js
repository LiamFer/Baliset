const TOKEN_KEY = 'baliset_jwt_token';

let unauthorizedHandler = null;

export class ApiError extends Error {
  constructor(status, message, fields = null) {
    super(message || `Erro HTTP ${status}`);
    this.status = status;
    this.fields = fields;
  }
}

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export function clearAuthToken() {
  setAuthToken('');
}

export function onUnauthorized(handler) {
  unauthorizedHandler = handler;
}

export async function apiFetch(path, options = {}) {
  const { body, headers = {}, skipAuthRedirect = false, ...rest } = options;
  const token = getAuthToken();

  const mergedHeaders = {
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...headers,
  };

  const res = await fetch(path, {
    ...rest,
    headers: mergedHeaders,
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });

  if (res.status === 204) return null;

  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    if (res.status === 401 && !skipAuthRedirect) {
      clearAuthToken();
      if (unauthorizedHandler) unauthorizedHandler();
    }
    throw new ApiError(res.status, data?.message || `Erro ${res.status}`, data?.fields || null);
  }

  return data;
}
