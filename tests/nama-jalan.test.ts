import { describe, expect, it } from 'vitest';
import { namaJalan } from '../scripts/field/nama-jalan.mts';
import { jalanPada, urlNamaJalan } from '../src/lib/route/namaJalan';
import { petunjukBelok } from '../src/lib/route/petunjuk';
import type { Coordinate } from '../src/types';

// M-D22: street names for the directions, from the road pack (OpenStreetMap names; most lanes have none).
describe('street names of the directions (M-D22)', () => {
  it('one name table per region: each pack road (cell, index) points at its name, 0 = none', () => {
    const cols: Record<string, ArrayLike<number>> = { c: new Uint16Array([0, 0, 1, 1]), i: new Uint32Array([0, 1, 0, 2]) };
    const names = ['Jalan Pajajaran', '', 'Jalan Pajajaran', 'Gang Kenari'];
    const f = namaJalan({ n: 4, col: ((k: string) => cols[k]) as never, str: ((_: string, k: number) => names[k] || null) as never }, 'kota_bogor');
    expect(f.nama).toEqual(['', 'Jalan Pajajaran', 'Gang Kenari']);
    expect(f.sel).toEqual({ 0: [1, 0], 1: [1, 0, 2] });
    expect(urlNamaJalan('https://cdn.test', { name: 'kota_bogor', geometry: '2026-11' })).toBe('https://cdn.test/graphs/2026-11/kota_bogor_nama2.json');
  });

  it('reads the street at a point of the route from its name changes', () => {
    const j: Array<[number, string]> = [[0, 'Jalan Pajajaran'], [12, ''], [20, 'Jalan Otista']];
    expect(jalanPada(j, 0)).toBe('Jalan Pajajaran');
    expect(jalanPada(j, 15)).toBe('');
    expect(jalanPada(j, 25)).toBe('Jalan Otista');
    expect(jalanPada(undefined, 5)).toBe('');
  });

  it('names the street walked into after a turn, and the first street', () => {
    const M_LAT = 1 / 110574, mLon = 1 / (111320 * Math.cos((6.6 * Math.PI) / 180));
    const pts: Coordinate[] = [];
    for (let x = 0; x <= 200; x += 10) pts.push({ lat: -6.6, lng: 106.8 + x * mLon });
    const belok = pts.length; // first point of the second street
    for (let y = 10; y <= 150; y += 10) pts.push({ lat: -6.6 + y * M_LAT, lng: 106.8 + 200 * mLon });
    const p = petunjukBelok(pts, 300, [[0, 'Jalan Pajajaran'], [belok - 1, 'Jalan Otista']]);
    expect(p.map((s) => s.text)).toEqual(['Jalan lurus di Jalan Pajajaran', 'Belok kiri ke Jalan Otista', 'Sampai di tujuan']);
    // the walker's own point before the road (a 40 m link without a name): the first step still names the road
    const dariGps = [{ lat: -6.6 - 40 * M_LAT, lng: 106.8 }, ...pts];
    expect(petunjukBelok(dariGps, 300, [[1, 'Jalan Pajajaran'], [belok, 'Jalan Otista']])[0].text).toBe('Jalan lurus di Jalan Pajajaran');
    // a lane without a name keeps the plain turn
    expect(petunjukBelok(pts, 300, [[0, 'Jalan Pajajaran'], [belok - 1, '']]).map((s) => s.text)[1]).toBe('Belok kiri');
  });
});
