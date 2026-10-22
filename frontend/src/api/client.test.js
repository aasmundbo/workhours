import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getEntries, getAuthStatus, onSignedOut, SignedOutError } from './client';

function stubFetch(response) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: false,
    json: async () => ({}),
    ...response,
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('api client — Cloudflare Access session handling', () => {
  let handler;
  let unsubscribe;

  beforeEach(() => {
    handler = vi.fn();
    unsubscribe = onSignedOut(handler);
  });

  afterEach(() => {
    unsubscribe();
    vi.unstubAllGlobals();
  });

  it('opaque redirect fires signed-out handler', async () => {
    // An expired Access session makes the edge answer API calls with a
    // cross-origin 302; with redirect: 'manual' that surfaces as opaqueredirect.
    stubFetch({ type: 'opaqueredirect', status: 0 });
    await expect(getEntries(2026, 10)).rejects.toBeInstanceOf(SignedOutError);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('401 fires signed-out handler', async () => {
    stubFetch({ type: 'basic', status: 401, json: async () => ({ error: 'Unauthorized' }) });
    await expect(getAuthStatus()).rejects.toBeInstanceOf(SignedOutError);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('503 does not fire handler and surfaces server error', async () => {
    stubFetch({ type: 'basic', status: 503, json: async () => ({ error: 'Auth keys unavailable' }) });
    const err = await getEntries(2026, 10).catch((e) => e);
    expect(err).not.toBeInstanceOf(SignedOutError);
    expect(err.message).toBe('Auth keys unavailable');
    expect(handler).not.toHaveBeenCalled();
  });

  it('requests use redirect manual', async () => {
    const fetchMock = stubFetch({ ok: true, type: 'basic', status: 200, json: async () => [] });
    await getEntries(2026, 10);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/entries?year=2026&month=10',
      expect.objectContaining({ redirect: 'manual' }),
    );
  });

  it('unsubscribe stops calls', async () => {
    unsubscribe();
    stubFetch({ type: 'basic', status: 401 });
    await expect(getEntries(2026, 10)).rejects.toBeInstanceOf(SignedOutError);
    expect(handler).not.toHaveBeenCalled();
  });
});
