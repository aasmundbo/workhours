import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

// Placeholders ("0830", "Optional note...") must read as hints, not as
// prefilled values: muted colour, and full opacity so Safari/Firefox don't
// fade the muted colour further or keep their own lighter default.
const __dirname = dirname(fileURLToPath(import.meta.url));
const indexCss = readFileSync(resolve(__dirname, 'index.css'), 'utf8');

describe('placeholder style', () => {
  it('gives input and textarea placeholders the muted text colour', () => {
    const rule = /input::placeholder,\s*textarea::placeholder\s*\{([^}]*)\}/.exec(indexCss);
    expect(rule).not.toBeNull();
    expect(rule[1]).toMatch(/color:\s*var\(--text-muted\)/);
    expect(rule[1]).toMatch(/opacity:\s*1/);
  });
});
