import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { arahMataAngin, jamTerdekat, panahLayar, type WindFile } from '../src/lib/nasional/angin';
import { bacaSetelan, simpanSetelan, SETELAN_AWAL } from '../src/lib/setelanPeta';

// a 3 x 3 grid of 1 degree around Bogor: wind from the south-west (225 degrees) at 4 m/s everywhere, two hours
const wind: WindFile = {
  format: 'angin', updated_at: '2026-12-01T14:00:00Z', sumber: 'uji', grid: { lon0: 105.8, lat0: -7.6, step: 1, nx: 3, ny: 3 },
  hours: ['2026-12-01T14:00:00Z', '2026-12-01T15:00:00Z'],
  speed: Array.from({ length: 9 }, () => [4, 4]), dir: Array.from({ length: 9 }, () => [225, 225]),
};

describe('wind arrows on the in-app map (M-F138)', () => {
  it('fills a screen grid with the interpolated wind and skips points outside the wind grid', () => {
    // a 400 x 300 px view spanning 106.0-107.6 E, -7.0 to -6.0 N: the right part lies east of the grid (107.8 E edge)
    const keLonLat = (x: number, y: number): [number, number] => [106.0 + (x / 400) * 2.0, -6.0 - (y / 300) * 1.0];
    const p = panahLayar(wind, 0, 400, 300, 100, keLonLat);
    expect(p.length).toBeGreaterThan(0);
    expect(p.every((a) => a.from === 225 && a.speed === 4)).toBe(true);
    expect(p.every((a) => a.x % 100 === 50 && a.y % 100 === 50)).toBe(true);
    // x = 350 px is 107.75 E, inside; a wider view puts columns east of 107.8 E outside the grid
    const lebar = panahLayar(wind, 0, 800, 300, 100, keLonLat);
    expect(lebar.length).toBeLessThan(8 * 3);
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
    expect(readFileSync('src/components/map/LeafletMap.tsx', 'utf8')).toMatch(/useAnginPeta\(map, !!showAngin, !!isDarkMode\)/);
    const mem = new Map<string, string>();
    const s = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
    expect(bacaSetelan(s).angin).toBe(false);
    simpanSetelan({ ...SETELAN_AWAL, angin: true }, s);
    expect(bacaSetelan(s).angin).toBe(true);
  });
});
