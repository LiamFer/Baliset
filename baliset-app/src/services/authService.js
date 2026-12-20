import { apiFetch, clearAuthToken, setAuthToken } from './apiClient.js';

export async function registerAccount({ displayName, email, password }) {
  const res = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { displayName, email, password },
    skipAuthRedirect: true,
  });
  if (res?.token) setAuthToken(res.token);
  return res;
}

export async function loginAccount({ email, password }) {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    skipAuthRedirect: true,
  });
  if (res?.token) setAuthToken(res.token);
  return res;
}

export async function fetchCurrentUser() {
  return apiFetch('/api/auth/me');
}

export function logoutAccount() {
  clearAuthToken();
}
