import { describe, expect, it } from 'vitest';
import { asalRute, cariAsal, labelAsal, tukarAsalTujuan } from '../src/lib/route/asal';
import type { POI } from '../src/lib/poi-api';

// M-D195 (Tristan 3 Dec, Google Maps "Choose start location"): the start of a route is the phone's position, a place found by
// name, or a tap on the map. A laptop without GPS (the final on the committee's laptop) picks a place or taps the map.
const gps = { lat: -6.59872, lng: 106.80963 };
const stasiun = { lat: -6.59446, lng: 106.79076, name: 'Stasiun Bogor' };

describe('asalRute', () => {
  it('uses the phone position in Lokasiku mode', () => {
    expect(asalRute('gps', null, gps)).toEqual(gps);
    expect(asalRute('gps', stasiun, gps)).toEqual(gps);
    expect(asalRute('gps', null, null)).toBeNull();
  });
  it('uses the chosen place in place mode, and nothing without one', () => {
    expect(asalRute('tempat', stasiun, gps)).toEqual({ lat: stasiun.lat, lng: stasiun.lng });
    expect(asalRute('tempat', null, gps)).toBeNull();
  });
  it('waits for a map tap in map mode (no start from the app)', () => {
    expect(asalRute('peta', stasiun, gps)).toBeNull();
  });
});

describe('labelAsal', () => {
  it('names what the route starts from', () => {
    expect(labelAsal('tempat', stasiun, true)).toBe('Stasiun Bogor');
    expect(labelAsal('gps', null, true)).toBe('Lokasiku');
    expect(labelAsal('gps', null, false)).toBe('Lokasiku (izin lokasi belum ada)');
    expect(labelAsal('peta', null, true)).toBe('Ketuk titik di peta');
  });
});

describe('tukarAsalTujuan', () => {
  it('swaps start and destination when both are known', () => {
    const tujuan = { lat: -6.59872, lng: 106.80963, name: 'FT Unpak' };
    expect(tukarAsalTujuan(stasiun, tujuan)).toEqual({ asal: tujuan, tujuan: stasiun });
  });
  it('does nothing without both ends', () => {
    expect(tukarAsalTujuan(null, stasiun)).toBeNull();
    expect(tukarAsalTujuan(stasiun, null)).toBeNull();
  });
});

describe('cariAsal', () => {
  const poi = (id: string, name: string, lat: number, lng: number): POI =>
    ({ id, name, coordinate: { lat, lng }, types: ['transit_station'], address: 'Kota Bogor' } as unknown as POI);
  const paket: Record<string, POI[]> = {
    kota_bogor: [poi('a', 'Stasiun Bogor', -6.59446, 106.79076), poi('b', 'Stasiun Bogor Paledang', -6.6006, 106.7932)],
    badung_denpasar: [poi('c', 'Stasiun Bogor Mini', -8.65, 115.2)],
  };
  const muat = async (w: string) => { if (!paket[w]) throw new Error('no pack'); return paket[w]; };
  it('finds places by name in the region packs, nearest region first, as start points', async () => {
    const r = await cariAsal('stasiun bogor', gps, ['kota_bogor', 'badung_denpasar'], muat);
    expect(r[0]).toMatchObject({ name: 'Stasiun Bogor', lat: -6.59446, lng: 106.79076 });
    expect(r.map((x) => x.name)).toContain('Stasiun Bogor Mini');
  });
  it('skips a region without a pack and an empty query', async () => {
    expect((await cariAsal('stasiun', gps, ['jakarta', 'kota_bogor'], muat)).length).toBeGreaterThan(0);
    expect(await cariAsal('  ', gps, ['kota_bogor'], muat)).toEqual([]);
  });
  it('returns at most six places and no duplicates', async () => {
    const r = await cariAsal('stasiun', gps, ['kota_bogor', 'kota_bogor'], muat);
    expect(r.length).toBeLessThanOrEqual(6);
    expect(new Set(r.map((x) => `${x.name}@${x.lat},${x.lng}`)).size).toBe(r.length);
  });
});
