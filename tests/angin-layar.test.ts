import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { arahMataAngin, gerakPartikel, jamTerdekat, jumlahPartikel, langkahDi, medanLayar, pxPerBingkai, UMUR_PARTIKEL, type WindFile } from '../src/lib/nasional/angin';
import { bacaSetelan, simpanSetelan, SETELAN_AWAL } from '../src/lib/setelanPeta';

// a 3 x 3 grid of 1 degree around Bogor: wind from the south-west (225 degrees) at 4 m/s everywhere, two hours
const wind: WindFile = {
  format: 'angin', updated_at: '2026-12-01T14:00:00Z', sumber: 'uji', grid: { lon0: 105.8, lat0: -7.6, step: 1, nx: 3, ny: 3 },
  hours: ['2026-12-01T14:00:00Z', '2026-12-01T15:00:00Z'],
  speed: Array.from({ length: 9 }, () => [4, 4]), dir: Array.from({ length: 9 }, () => [225, 225]),
};

describe('wind arrows on the in-app map (M-F138)', () => {
  // M-F141: particles instead of arrows
  it('builds a screen field of steps pointing where the wind blows, at a pace set by the speed only', () => {
    const keLonLat = (x: number, y: number): [number, number] => [106.0 + (x / 400) * 2.0, -6.0 - (y / 300) * 1.0];
    const m = medanLayar(wind, 0, 400, 300, 24, keLonLat);
    expect(m.kolom).toBe(Math.ceil(400 / 24) + 1);
    const v = langkahDi(m, 100, 100)!;
    // from the south-west (225 degrees): blows to the north-east = right (+x) and up (-y) on screen
    expect(v[0]).toBeGreaterThan(0);
    expect(v[1]).toBeLessThan(0);
    expect(Math.hypot(v[0], v[1])).toBeCloseTo(pxPerBingkai(4), 5);
    // the right edge of the view lies east of the wind grid (107.8 E): no step there
    expect(langkahDi(m, 395, 100)).toBeNull();
    expect(langkahDi(m, -5, 100)).toBeNull();
    expect(pxPerBingkai(0)).toBe(0.4);
    expect(pxPerBingkai(30)).toBe(3);
  });
  it('moves a particle along the field and reseeds it when old or outside', () => {
    const keLonLat = (x: number, y: number): [number, number] => [106.0 + (x / 400) * 1.0, -6.0 - (y / 300) * 1.0];
    const m = medanLayar(wind, 0, 400, 300, 24, keLonLat);
    const p = { x: 200, y: 150, umur: 0 };
    const s = gerakPartikel(p, m, 400, 300, () => 0.5)!;
    expect(s[0]).toBe(200);
    expect(p.x).toBeGreaterThan(200);
    expect(p.umur).toBe(1);
    const tua = { x: 200, y: 150, umur: UMUR_PARTIKEL };
    expect(gerakPartikel(tua, m, 400, 300, () => 0.25)).toBeNull();
    expect(tua).toEqual({ x: 100, y: 75, umur: Math.floor(0.25 * UMUR_PARTIKEL * 0.5) });
    expect(jumlahPartikel(412, 915)).toBe(Math.round((412 * 915) / 650));
    expect(jumlahPartikel(1920, 1080)).toBe(900);
  });
  it('names the wind by the eight compass points and picks the hour closest to now', () => {
    expect(arahMataAngin(225)).toBe('barat daya');
    expect(arahMataAngin(0)).toBe('utara');
    expect(arahMataAngin(350)).toBe('utara');
    expect(arahMataAngin(100)).toBe('timur');
    expect(jamTerdekat(wind, Date.parse('2026-12-01T14:40:00Z'))).toBe(1);
    expect(jamTerdekat(null)).toBe(0);
  });
  it('the layer panel offers wind instead of the green-space highlight, and the choice is kept', () => {
    const sheet = readFileSync('src/components/map/MapLayersSheet.tsx', 'utf8');
    expect(sheet).toContain('Arah angin');
    expect(sheet).not.toContain('Ruang Hijau');
    const home = readFileSync('src/pages/HomePage.tsx', 'utf8');
    expect(home).toMatch(/showAngin=\{showAngin\}/);
    expect(readFileSync('src/components/map/LeafletMap.tsx', 'utf8')).toMatch(/useAnginPeta\(map, !!showAngin, !!isDarkMode, mapStyle === 'satellite'\)/); // M-D74
    const lap = readFileSync('src/components/map/LapisanAngin.ts', 'utf8');
    expect(lap).toMatch(/map\.on\('movestart zoomstart', this\.henti, this\)/); // still during gestures
    expect(lap).toMatch(/prefers-reduced-motion: reduce/);
    expect(lap).toMatch(/visibilitychange/);
    const mem = new Map<string, string>();
    const s = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
    expect(bacaSetelan(s).angin).toBe(false);
    simpanSetelan({ ...SETELAN_AWAL, angin: true }, s);
    expect(bacaSetelan(s).angin).toBe(true);
  });
});

// M-K45: axe color-contrast flagged the active pollutant tab of the layer panel (sky-600 on gray-50 was 3.84:1)
describe('layer panel text contrast (M-K45)', () => {
  it('uses sky-700 for active tabs and labels on the light panel', () => {
    const sheet = readFileSync('src/components/map/MapLayersSheet.tsx', 'utf8');
    expect(sheet).not.toMatch(/text-sky-600/);
    expect(sheet).toMatch(/'text-sky-700 dark:text-sky-400'/);
  });
});
