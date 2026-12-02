import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gayaGaris, pitaLangkah, pxPerBingkai, warnaPita } from '../src/lib/nasional/angin';

// M-D74 (Tristan 2 Dec 12.04: on the satellite map the wind particles were faint): colour by speed, bright over imagery
const luminans = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const kontras = (a: string, b: string) => { const [x, y] = [luminans(a), luminans(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('wind particle colours (M-D74)', () => {
  it('bands a step by the speed it stands for: <5, 5-10, 10-20, 20-30, >=30 km/h', () => {
    const step = (kmj: number) => pxPerBingkai(kmj / 3.6);
    expect(pitaLangkah(step(3), 0)).toBe(0);
    expect(pitaLangkah(0, step(7))).toBe(1);
    expect(pitaLangkah(step(15) * 0.6, step(15) * 0.8)).toBe(2);
    expect(pitaLangkah(step(25), 0)).toBe(3);
    expect(pitaLangkah(step(40), 0)).toBe(4);
  });
  it('five colours per palette; the bright one stands out on dark imagery, the dark one on the light map', () => {
    for (const t of [true, false]) expect(warnaPita(t)).toHaveLength(5);
    const citraGelap = '#1f3a3d'; // typical sea and forest of the satellite tiles (Tristan's screenshot)
    for (const w of warnaPita(true)) expect(kontras(w, citraGelap)).toBeGreaterThan(4.5);
    for (const w of warnaPita(false)) expect(kontras(w, '#f8fafc')).toBeGreaterThan(3);
    expect(gayaGaris(true).alpha).toBeGreaterThan(gayaGaris(false).alpha);
  });
  it('the layer strokes one path per band and knows the satellite base', () => {
    const src = readFileSync('src/components/map/LapisanAngin.ts', 'utf8');
    expect(src).toContain('pitaLangkah(s[2] - s[0], s[3] - s[1])');
    expect(src).toContain('g.stroke(j)');
    expect(src).toContain('this.terang = gelap || satelit');
    expect(readFileSync('src/components/map/LeafletMap.tsx', 'utf8')).toContain("useAnginPeta(map, !!showAngin, !!isDarkMode, mapStyle === 'satellite')");
  });
});
