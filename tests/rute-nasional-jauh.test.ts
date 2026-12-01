import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { jarakM, lebarKoridorM, ubinKoridor, ubinKotak, ubinRute } from '../src/lib/nasional/koridor';
import { bangunGraf, simpulTerdekat, type UbinRuas } from '../src/lib/nasional/grafNasional';
import { cariRuteNasional, kecepatanMotor, ruteMotorNasional } from '../src/lib/nasional/cariNasional';
import { bolehRuteNasional, BATAS_NASIONAL_KM } from '../src/lib/nasional/ruteNasional';
import { MAKS_UBIN_RUTE } from '../src/lib/nasional/koridor';

const tabanan = { lat: -8.54, lng: 115.125 }, kuta = { lat: -8.718, lng: 115.169 };
const monas = { lat: -6.1754, lng: 106.8272 }, rambutan = { lat: -6.3083, lng: 106.8822 };

describe('tiles along a long trip outside the pilot regions (M-F02)', () => {
  it('a 20 km trip fits the tile limit and needs no more tiles than the old box', () => {
    const t = ubinRute(tabanan, kuta);
    expect(jarakM(tabanan, kuta)).toBeGreaterThan(20000);
    expect(t.length).toBeLessThanOrEqual(MAKS_UBIN_RUTE);
    expect(t.length).toBeLessThanOrEqual(ubinKotak(tabanan, kuta).length);
  });

  it('a diagonal 16 km trip in Jakarta takes the corridor, clearly fewer tiles than the box', () => {
    const k = ubinKoridor(monas, rambutan), x = ubinKotak(monas, rambutan);
    expect(k.length).toBeLessThan(x.length);
    expect(ubinRute(monas, rambutan)).toEqual(k);
  });

  it('the corridor holds the tiles of both ends, starts near the start, and has no tile twice', () => {
    const k = ubinKoridor(monas, rambutan);
    const keys = k.map(([z, x, y]) => `${z}/${x}/${y}`);
    expect(new Set(keys).size).toBe(keys.length);
    const tileOfP = (p: { lat: number; lng: number }) => {
      const n = 2 ** 14;
      const x = Math.floor(((p.lng + 180) / 360) * n);
      const y = Math.floor(((1 - Math.log(Math.tan((p.lat * Math.PI) / 180) + 1 / Math.cos((p.lat * Math.PI) / 180)) / Math.PI) / 2) * n);
      return `14/${x}/${y}`;
    };
    expect(keys).toContain(tileOfP(monas));
    expect(keys).toContain(tileOfP(rambutan));
    expect(keys[0]).toBe(tileOfP(monas));
  });

  it('a 40 km motor trip, the longest allowed, still fits the tile limit', () => {
    const b = { lat: -6.1754 - 0.25, lng: 106.8272 + 0.26 }; // about 40 km south-east of Monas
    expect(jarakM(monas, b)).toBeGreaterThan(39000);
    expect(jarakM(monas, b)).toBeLessThan(BATAS_NASIONAL_KM.motor * 1000);
    expect(ubinRute(monas, b).length).toBeLessThanOrEqual(MAKS_UBIN_RUTE);
  });

  it('the corridor widens with the trip but stays between 0.9 and 1.8 km either side', () => {
    expect(lebarKoridorM(1000)).toBe(900);
    expect(lebarKoridorM(10000)).toBe(1500);
    expect(lebarKoridorM(40000)).toBe(1800);
  });
});

describe('limits and reasons outside the pilot regions (M-F02)', () => {
  it('a 20 km trip is allowed walking and by motor (was refused above 6 km)', () => {
    expect(bolehRuteNasional(tabanan, kuta, 'walk').boleh).toBe(true);
    expect(bolehRuteNasional(tabanan, kuta, 'motor').boleh).toBe(true);
  });

  it('beyond the limit the reason names the limit, the distance, and for walking suggests motor', () => {
    const jauh = { lat: -8.54 + 0.27, lng: 115.125 }; // about 30 km north
    const w = bolehRuteNasional(kuta, jauh, 'walk');
    expect(w.boleh).toBe(false);
    if (!w.boleh) { expect(w.alasan).toMatch(/paling jauh 25 km/); expect(w.alasan).toMatch(/pilih Motor/); }
    const m = bolehRuteNasional(monas, { lat: -6.9, lng: 107.6 }, 'motor'); // Bandung, about 115 km
    expect(m.boleh).toBe(false);
    if (!m.boleh) { expect(m.alasan).toMatch(/motor/); expect(m.alasan).not.toMatch(/pilih Motor/); }
  });
});

// a small road grid: [class, nox, [lon, lat], ...]
function ubin(...ruas: Array<[number, number, ...Array<[number, number]>]>): UbinRuas {
  const coords: number[] = [], offs: number[] = [0], nox: number[] = [], k: number[] = [];
  for (const [kelas, x, ...pts] of ruas) { for (const [lo, la] of pts) coords.push(lo, la); offs.push(coords.length / 2); nox.push(x); k.push(kelas); }
  return { coords: Float32Array.from(coords), offs: Uint32Array.from(offs), nox: Float32Array.from(nox), k: Uint8Array.from(k) };
}
const L0 = 115.2, B0 = -8.6, D = 0.005; // about 550 m

describe('motor routes on the national graph (M-F02)', () => {
  // a primary road along the south (busy), a residential street 220 m north (quiet), joined at both ends
  const N = 0.002;
  const t = ubin(
    [3, 40, [L0, B0], [L0 + D, B0], [L0 + 2 * D, B0], [L0 + 3 * D, B0], [L0 + 4 * D, B0]],
    [7, 1, [L0, B0 + N], [L0 + D, B0 + N], [L0 + 2 * D, B0 + N], [L0 + 3 * D, B0 + N], [L0 + 4 * D, B0 + N]],
    [7, 1, [L0, B0], [L0, B0 + N]],
    [7, 1, [L0 + 4 * D, B0], [L0 + 4 * D, B0 + N]],
  );
  const g = bangunGraf([t]);
  const s = simpulTerdekat(g, B0, L0), e = simpulTerdekat(g, B0, L0 + 4 * D);

  it('speeds follow the road class (primary faster than residential)', () => {
    const prim = Array.from({ length: g.m }, (_, i) => i).find((i) => g.kelas[i] === 3)!;
    const res = Array.from({ length: g.m }, (_, i) => i).find((i) => g.kelas[i] === 7)!;
    expect(kecepatanMotor(g, prim)).toBeCloseTo(35 / 3.6, 5);
    expect(kecepatanMotor(g, res)).toBeCloseTo(15 / 3.6, 5);
  });

  it('keeps off the long residential street away from the ends (zona napas), so the motor route takes the primary road', () => {
    const r = ruteMotorNasional(g, s, e);
    expect(r.routes.length).toBeGreaterThan(0);
    expect(r.aksesM).toBe(500);
    // every route stays on the primary road: about 2.2 km
    for (const q of r.routes) expect(q.lengthM).toBeLessThan(2300);
  });

  it('a walk may take the quiet street: its cleanest route is the northern loop', () => {
    const w = cariRuteNasional(g, s, e, 'walk');
    expect(w.routes.length).toBeGreaterThan(1);
    expect(w.routes[w.routes.length - 1].lengthM).toBeGreaterThan(2300);
    expect(w.kecepatan(0)).toBeCloseTo(1.3, 5);
  });

  it('when the only way runs through local streets, the access rule widens instead of failing', () => {
    // 5.5 km of residential with vertices 1.1 km apart: the middle ones lie more than 1.5 km from both ends
    const lokal = bangunGraf([ubin([7, 1, [L0, B0], [L0 + 2 * D, B0], [L0 + 4 * D, B0], [L0 + 6 * D, B0], [L0 + 8 * D, B0], [L0 + 10 * D, B0]])]);
    const a = simpulTerdekat(lokal, B0, L0), b = simpulTerdekat(lokal, B0, L0 + 10 * D);
    const r = ruteMotorNasional(lokal, a, b);
    expect(r.routes.length).toBe(1);
    expect(r.aksesM).toBe(Infinity);
  });
});

describe('M-F123: rute pedesaan yang jalannya memutar jauh', async () => {
  const { tahapUbinRute, ubinRuteLebar, ubinRute: koridor, MAKS_UBIN_RUTE: MAKS } = await import('../src/lib/nasional/koridor');
  // two points 1.9 km apart in rural Bali that a car router joins only by a 15 km detour (OSRM, 1 Des 2026)
  const a = { lat: -8.449566, lng: 115.419363 }, b = { lat: -8.466217, lng: 115.416541 };
  it('koridor dulu, lalu kotak lebih lebar, lalu yang terlebar yang muat; tiap tahap lebih banyak ubin', () => {
    const t = tahapUbinRute(a, b);
    expect(t[0]).toEqual(koridor(a, b));
    for (let i = 1; i < t.length; i++) {
      expect(t[i].length).toBeGreaterThan(t[i - 1].length);
      expect(t[i].length).toBeLessThanOrEqual(MAKS);
    }
    expect(t.length).toBeGreaterThanOrEqual(2);
  });
  it('kotak lebar memuat semua ubin koridor dan mulai dari tengah', () => {
    const k = new Set(koridor(a, b).map((x) => x.join('/')));
    const l = ubinRuteLebar(a, b).map((x) => x.join('/'));
    for (const x of k) expect(l).toContain(x);
    expect(ubinRuteLebar(a, b, 12000).length).toBeLessThanOrEqual(MAKS);
  });
  it('pekerja rute mencoba semua tahap sebelum menyerah', () => {
    const w = readFileSync('src/workers/asapNasional.worker.ts', 'utf8');
    expect(w).toMatch(/tahapUbinRute\(q\.from, q\.to\)/);
    expect(w).toMatch(/if \(cari\.routes\.length\) break;/);
  });
});
