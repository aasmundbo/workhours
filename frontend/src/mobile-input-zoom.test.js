import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

// iOS Safari (and some other mobile browsers) auto-zoom the page whenever a
// focused text input/select/textarea has a computed font-size below 16px.
// These tests guard against that regressing: either every such element
// must render at >= 16px, or a mobile-width media query must force it to
// 16px. They also confirm we haven't "fixed" the bug by disabling
// pinch-zoom in the viewport meta tag, which would be an accessibility
// regression.

const __dirname = dirname(fileURLToPath(import.meta.url));
const indexCss = readFileSync(resolve(__dirname, 'index.css'), 'utf8');
const indexHtml = readFileSync(resolve(__dirname, '../index.html'), 'utf8');

function remToPx(value) {
  const match = /^([\d.]+)rem$/.exec(value.trim());
  if (match) return parseFloat(match[1]) * 16; // no root font-size override in this app
  const pxMatch = /^([\d.]+)px$/.exec(value.trim());
  if (pxMatch) return parseFloat(pxMatch[1]);
  return null;
}

describe('mobile input zoom prevention', () => {
  it('does not disable user zoom via the viewport meta tag', () => {
    const viewportMatch = /<meta\s+name="viewport"\s+content="([^"]*)"/i.exec(indexHtml);
    expect(viewportMatch).not.toBeNull();
    const content = viewportMatch[1];
    expect(content).not.toMatch(/user-scalable\s*=\s*no/i);
    expect(content).not.toMatch(/maximum-scale\s*=\s*1(\.0*)?\b/i);
  });

  it('forces input/select/textarea font-size to >= 16px on mobile-width screens', () => {
    const mobileBlockMatch = /@media\s*\(max-width:\s*768px\)\s*\{([^}]*\{[^}]*\})/.exec(indexCss);
    expect(mobileBlockMatch).not.toBeNull();

    const block = mobileBlockMatch[0];
    expect(block).toMatch(/input/);
    expect(block).toMatch(/select/);
    expect(block).toMatch(/textarea/);

    const fontSizeMatch = /font-size:\s*([^;!]+)(!important)?;/.exec(block);
    expect(fontSizeMatch).not.toBeNull();
    expect(remToPx(fontSizeMatch[1])).toBeGreaterThanOrEqual(16);
    // !important is required here since several component stylesheets set
    // their own font-size on specific input classes (e.g. .login-input,
    // .time-input-field) with higher specificity than a bare element
    // selector, which would otherwise win over this media query.
    expect(fontSizeMatch[2]).toBe('!important');
  });

  it('the base (non-mobile) input/select/textarea rule is documented as a deliberate desktop-only size', () => {
    const baseRuleMatch = /input,\s*select,\s*textarea\s*\{([^}]*)\}/.exec(indexCss);
    expect(baseRuleMatch).not.toBeNull();
    const fontSizeMatch = /font-size:\s*([^;]+);/.exec(baseRuleMatch[1]);
    expect(fontSizeMatch).not.toBeNull();
    // This assertion documents current behavior (sub-16px on desktop is
    // fine) rather than mandating it; the mobile media query test above is
    // what actually prevents the zoom bug.
    expect(remToPx(fontSizeMatch[1].trim())).toBeLessThan(16);
  });
});
