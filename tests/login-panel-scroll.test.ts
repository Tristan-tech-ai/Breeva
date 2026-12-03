import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// M-D250 (Tristan 3 Dec: "Masuk sebagai tamu" cut off on a laptop): a panel that centres its card with items-center pushes the
// top of a card taller than the screen above the scroll origin, where it cannot be reached (measured -117 px at 1366x657).
// The login panel scrolls and centres its card with auto margins instead.
describe('M-D250 login panel', () => {
  const src = readFileSync('src/pages/LoginPage.tsx', 'utf8');
  const i = src.indexOf('data-panel-masuk');
  const panel = src.slice(src.lastIndexOf('<div', i), src.indexOf('>', i));
  const kartu = src.slice(i, src.indexOf('>', src.indexOf('className="w-full max-w-md', i)));

  it('scrolls on every screen size and does not centre with items-center', () => {
    expect(i).toBeGreaterThan(0);
    expect(panel).toContain('overflow-y-auto');
    expect(panel).not.toMatch(/\blg:overflow-y-auto\b/);
    expect(panel).not.toMatch(/\bitems-center\b/);
    expect(panel).toContain('min-h-0');
  });

  it('centres the card with auto margins, so a tall card starts at the top', () => {
    expect(kartu).toContain('my-auto');
  });
});
