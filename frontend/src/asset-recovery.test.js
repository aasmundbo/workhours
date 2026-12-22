import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

// Right after a Cloudflare Access login, the iOS home-screen app often fails
// to load the CSS/JS bundle and stays white; opening it again works. An inline
// script in index.html (it can't live in the bundle that fails) does that once.

const __dirname = dirname(fileURLToPath(import.meta.url));
const indexHtml = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
const ORIGIN = 'https://app.example';

let pings;
let cleanup;

// Runs the real inline script as one page load; returns its location stub.
function loadPage({ storage = window.sessionStorage } = {}) {
  cleanup?.();
  const script = /<script id="asset-recovery">([\s\S]*?)<\/script>/.exec(indexHtml)?.[1] ?? '';
  const listeners = [];
  const win = {
    addEventListener: (...args) => { listeners.push(args); window.addEventListener(...args); },
  };
  const location = { origin: ORIGIN, pathname: '/week', search: '?homescreen=1', replace: vi.fn() };
  class FakeImage { set src(url) { pings.push(url); } }
  new Function('window', 'location', 'sessionStorage', 'Image', script)(win, location, storage, FakeImage);
  cleanup = () => listeners.forEach((args) => window.removeEventListener(...args));
  return location;
}

function failToLoad(tag, url) {
  const el = document.createElement(tag);
  // Set as own properties so jsdom doesn't try to fetch anything.
  Object.defineProperty(el, tag === 'link' ? 'href' : 'src', { value: url });
  document.body.appendChild(el);
  el.dispatchEvent(new Event('error'));
  el.remove();
}

describe('recovery from a failed bundle load', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    pings = [];
    window.sessionStorage.clear();
  });
  afterEach(() => {
    cleanup?.();
    cleanup = null;
    vi.useRealTimers();
  });

  it.each([['script', 'index-a.js'], ['link', 'index-a.css']])('reopens the page when a bundle %s fails', (tag, file) => {
    const location = loadPage();
    failToLoad(tag, `${ORIGIN}/assets/${file}`);
    vi.runAllTimers();
    expect(location.replace).toHaveBeenCalledWith('/week?homescreen=1');
    expect(pings).toEqual([expect.stringContaining('diag=asset-retry')]);
  });

  it('reopens only once when both CSS and JS fail', () => {
    const location = loadPage();
    failToLoad('link', `${ORIGIN}/assets/index-a.css`);
    failToLoad('script', `${ORIGIN}/assets/index-a.js`);
    vi.runAllTimers();
    expect(location.replace).toHaveBeenCalledTimes(1);
  });

  it('does not loop when the reopened page fails too', () => {
    loadPage();
    failToLoad('script', `${ORIGIN}/assets/index-a.js`);
    vi.runAllTimers();
    const second = loadPage();
    failToLoad('script', `${ORIGIN}/assets/index-a.js`);
    vi.runAllTimers();
    expect(second.replace).not.toHaveBeenCalled();
    expect(pings[1]).toContain('diag=asset-gaveup');
  });

  it('recovers again from a later, separate failure', () => {
    loadPage();
    failToLoad('script', `${ORIGIN}/assets/index-a.js`);
    vi.runAllTimers();
    vi.advanceTimersByTime(60_000);
    const later = loadPage();
    failToLoad('script', `${ORIGIN}/assets/index-a.js`);
    vi.runAllTimers();
    expect(later.replace).toHaveBeenCalledTimes(1);
  });

  it('ignores failures outside the bundle, such as Google Fonts', () => {
    const location = loadPage();
    failToLoad('link', 'https://fonts.googleapis.com/css2');
    failToLoad('img', `${ORIGIN}/favicon.png`);
    window.dispatchEvent(new ErrorEvent('error', { message: 'runtime error' }));
    vi.runAllTimers();
    expect(location.replace).not.toHaveBeenCalled();
    expect(pings).toEqual([]);
  });

  it('does not reopen without working storage, since it could loop', () => {
    const blocked = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    };
    const location = loadPage({ storage: blocked });
    failToLoad('script', `${ORIGIN}/assets/index-a.js`);
    vi.runAllTimers();
    expect(location.replace).not.toHaveBeenCalled();
    expect(pings[0]).toContain('diag=asset-gaveup');
  });
});
