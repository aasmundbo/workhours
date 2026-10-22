const BASE = '/api';

// Sign-in happens at Cloudflare Access, in front of the app.
export const ACCESS_LOGOUT_URL = '/cdn-cgi/access/logout';

export class SignedOutError extends Error {
  constructor() {
    super('Your Cloudflare Access session has ended.');
    this.name = 'SignedOutError';
  }
}

let signedOutHandler = null;

export function onSignedOut(handler) {
  signedOutHandler = handler;
  return () => {
    if (signedOutHandler === handler) signedOutHandler = null;
  };
}

async function request(url, options = {}) {
  const res = await fetch(`${BASE}${url}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    // An expired Access session answers API calls with a cross-origin
    // redirect to the login page. Following it would fail as an opaque
    // CORS error; 'manual' lets us recognise it as "signed out".
    redirect: 'manual',
    ...options,
  });
  if (res.type === 'opaqueredirect' || res.status === 401) {
    if (signedOutHandler) signedOutHandler();
    throw new SignedOutError();
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Request failed: ${res.status}`);
  }
  return res.json();
}

export function getEntries(year, month) {
  return request(`/entries?year=${year}&month=${month}`);
}

export function createEntry(data) {
  return request('/entries', { method: 'POST', body: JSON.stringify(data) });
}

export function updateEntry(id, data) {
  return request(`/entries/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

export function deleteEntry(id) {
  return request(`/entries/${id}`, { method: 'DELETE' });
}

export function getStats(year, month) {
  return request(`/stats?year=${year}&month=${month}`);
}

export function getOffDays(year, month) {
  return request(`/off-days?year=${year}&month=${month}`);
}

export function addOffDay(date) {
  return request('/off-days', { method: 'POST', body: JSON.stringify({ date }) });
}

export function removeOffDay(date) {
  return request(`/off-days/${date}`, { method: 'DELETE' });
}

export function getAuthStatus() {
  return request('/auth/status');
}
