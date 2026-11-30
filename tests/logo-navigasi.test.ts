import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-F64 (simpan Kota Bogor lalu tanpa internet, 1 Des): the bottom bar showed a broken image offline. Its logo was
// logo-breeva.svg (395 KB, a raster embedded in an SVG), left out of the precache on purpose, for a 36 px icon. The bar now
// uses a 108 px PNG, which the precache glob (png) takes and which costs a first visit about 9 KB instead of about 290 KB.
describe('bottom bar logo works offline (M-F64)', () => {
  it('imports the small PNG, not the heavy SVG', () => {
    const src = readFileSync('src/components/layout/BottomNavigation.tsx', 'utf8');
    expect(src).toMatch(/from '\.\.\/\.\.\/assets\/logo-breeva-nav\.png'/);
    expect(src).not.toMatch(/logo-breeva\.svg/);
  });

  it('keeps the PNG small and inside the precache glob', () => {
    expect(statSync('src/assets/logo-breeva-nav.png').size).toBeLessThanOrEqual(20_000);
    const vite = readFileSync('vite.config.ts', 'utf8');
    expect(vite).toMatch(/globPatterns: \['\*\*\/\*\.\{js,css,html,png,webp,woff2\}'\]/);
  });
});
