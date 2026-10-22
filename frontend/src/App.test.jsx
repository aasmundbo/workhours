import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

vi.mock('./api/client', async () => {
  const actual = await vi.importActual('./api/client');
  return {
    ...actual,
    getAuthStatus: vi.fn(),
    getEntries: vi.fn().mockResolvedValue([]),
    getOffDays: vi.fn().mockResolvedValue([]),
    getStats: vi.fn().mockResolvedValue({}),
  };
});

describe('App — Cloudflare Access sign-in states', () => {
  let originalLocation;

  beforeEach(() => {
    originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { ...originalLocation, pathname: '/', assign: vi.fn(), reload: vi.fn() },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, writable: true, value: originalLocation });
    vi.clearAllMocks();
  });

  it('shows the signed-out screen with Reload when the Access session has ended', async () => {
    const { getAuthStatus, SignedOutError } = await import('./api/client');
    getAuthStatus.mockRejectedValueOnce(new SignedOutError());
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(/session has ended/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reload/i }));
    expect(window.location.reload).toHaveBeenCalled();
  });

  it('renders the app with no password prompt when signed in', async () => {
    const { getAuthStatus } = await import('./api/client');
    getAuthStatus.mockResolvedValueOnce({ authenticated: true, email: 'user@example.com' });
    render(<App />);

    expect(await screen.findByText('WEEK')).toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).toBeNull();
  });

  it('shows the server error with Retry (not signed-out) when auth keys are unavailable', async () => {
    const { getAuthStatus } = await import('./api/client');
    getAuthStatus
      .mockRejectedValueOnce(new Error('Auth keys unavailable'))
      .mockResolvedValueOnce({ authenticated: true, email: 'user@example.com' });
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText('Auth keys unavailable')).toBeInTheDocument();
    expect(screen.queryByText(/session has ended/i)).toBeNull();
    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('WEEK')).toBeInTheDocument();
  });

  it('Sign Out goes to the Cloudflare Access logout endpoint', async () => {
    const { getAuthStatus } = await import('./api/client');
    getAuthStatus.mockResolvedValueOnce({ authenticated: true, email: 'user@example.com' });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /sign out/i }));
    expect(window.location.assign).toHaveBeenCalledWith('/cdn-cgi/access/logout');
  });
});
