import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// M-D111 (Tristan 2 Des, photo while walking): the wind label (LapisanAngin, 76 px from the map top) sat on the
// turn-by-turn card. While a walk is tracked Beranda marks the body and the stylesheet hides the label; the particles
// stay. The browser check (Beranda, Stasiun Bogor, Mulai, Batal) is .claude/loop/m_d111_angin_nav.mjs in the loop.
describe('no wind label over the navigation card (M-D111)', () => {
  it('the stylesheet hides the wind label while navigating, over the inline display the layer sets', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toMatch(/body\[data-navigasi\]\s+\[data-angin-label\]\s*\{\s*display:\s*none\s*!important;?\s*\}/);
    expect(readFileSync('src/components/map/LapisanAngin.ts', 'utf8')).toContain("setAttribute('data-angin-label', '')");
  });

  it('Beranda sets data-navigasi only while a walk is tracked and removes it afterwards', () => {
    const src = readFileSync('src/pages/HomePage.tsx', 'utf8');
    expect(src).toContain("document.body.setAttribute('data-navigasi', '')");
    expect(src).toContain("return () => document.body.removeAttribute('data-navigasi')");
    expect(src).toMatch(/if \(!isTracking\) return;\s*document\.body\.setAttribute\('data-navigasi'/);
  });
});
