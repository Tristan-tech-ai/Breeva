import { describe, expect, it } from 'vitest';
import { beda, jenisBelok, petunjukBelok, teksJarak, teksLisan } from '../src/lib/route/petunjuk';
import type { Coordinate } from '../src/types';

const M_LAT = 1 / 110574;
const mLon = (lat: number) => 1 / (111320 * Math.cos((lat * Math.PI) / 180));
const lat0 = -6.6, lng0 = 106.8;
/** A line from metre offsets [east, north] around a point near Bogor, one vertex every `step` metres. */
function garis(titik: Array<[number, number]>, step = 10): Coordinate[] {
  const out: Coordinate[] = [];
  for (let k = 0; k + 1 < titik.length; k++) {
    const [x0, y0] = titik[k], [x1, y1] = titik[k + 1];
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 0; i < n; i++) { const f = i / n; out.push({ lat: lat0 + (y0 + f * (y1 - y0)) * M_LAT, lng: lng0 + (x0 + f * (x1 - x0)) * mLon(lat0) }); }
  }
  const [x, y] = titik[titik.length - 1];
  out.push({ lat: lat0 + y * M_LAT, lng: lng0 + x * mLon(lat0) });
  return out;
}

describe('turn-by-turn directions from the route line (M-D16)', () => {
  it('east 200 m then north 150 m: straight, a left turn, arrival, with the distances', () => {
    const p = petunjukBelok(garis([[0, 0], [200, 0], [200, 150]]), 300);
    expect(p.map((s) => s.text)).toEqual(['Jalan lurus', 'Belok kiri', 'Sampai di tujuan']);
    expect(p.map((s) => s.type)).toEqual([6, 0, 11]);
    expect(p[0].distance).toBeGreaterThan(190);
    expect(p[0].distance).toBeLessThan(210);
    expect(p[1].distance).toBeGreaterThan(140);
    expect(p[1].distance).toBeLessThan(160);
    expect(p[0].duration + p[1].duration).toBeCloseTo(300, -1);
  });

  it('right, sharp and slight turns are named by their angle', () => {
    expect(petunjukBelok(garis([[0, 0], [200, 0], [200, -150]]), 300)[1].text).toBe('Belok kanan');
    expect(petunjukBelok(garis([[0, 0], [200, 0], [60, 60]]), 300)[1].text).toBe('Belok tajam ke kiri');
    expect(jenisBelok(40).teks).toBe('Agak ke kanan');
    expect(jenisBelok(-130).type).toBe(2);
    expect(beda(350, 10)).toBe(20);
    expect(beda(10, 350)).toBe(-20);
  });

  it('a gently curving road and a jagged line give no turn', () => {
    const busur: Array<[number, number]> = [];
    for (let a = 0; a <= 90; a += 5) busur.push([400 * Math.sin((a * Math.PI) / 180), 400 - 400 * Math.cos((a * Math.PI) / 180)]);
    expect(petunjukBelok(garis(busur, 10), 600).map((s) => s.type)).toEqual([6, 11]);
    const gerigi: Array<[number, number]> = Array.from({ length: 31 }, (_, i) => [i * 10, i % 2 ? 2 : -2]);
    expect(petunjukBelok(garis(gerigi, 10), 300).map((s) => s.type)).toEqual([6, 11]);
  });

  it('a short or empty line gives nothing to follow; distances read the Indonesian way', () => {
    expect(petunjukBelok([], 10)).toEqual([]);
    expect(petunjukBelok([{ lat: lat0, lng: lng0 }], 10)).toEqual([]);
    expect(teksJarak(183)).toBe('180 m');
    expect(teksJarak(1234)).toBe('1,2 km');
  });
});

describe('spoken directions (M-D16)', () => {
  it('says the turn and how far to walk after it, in Indonesian', () => {
    expect(teksLisan({ text: 'Belok kiri', distance: 183, duration: 0, type: 0, waypoint_index: 3 })).toBe('Belok kiri, lalu 180 meter');
    expect(teksLisan({ text: 'Belok kanan', distance: 1234, duration: 0, type: 1, waypoint_index: 3 })).toBe('Belok kanan, lalu 1,2 kilometer');
    expect(teksLisan({ text: 'Belok kanan', distance: 30, duration: 0, type: 1, waypoint_index: 3 })).toBe('Belok kanan');
    expect(teksLisan({ text: 'Sampai di tujuan', distance: 0, duration: 0, type: 11, waypoint_index: 9 })).toBe('Sampai di tujuan');
  });
});

describe('a turn that keeps to the same street (M-D35)', async () => {
  const { petunjukBelok: pb } = await import('../src/lib/route/petunjuk');
  it('says "untuk tetap di <jalan>", as Valhalla says "to stay on"', () => {
    const LAT = -6.6, LNG = 106.8, k = 111320 * Math.cos((LAT * Math.PI) / 180);
    const pts = [];
    for (let y = 0; y <= 200; y += 20) pts.push({ lat: LAT + y / 110574, lng: LNG });
    for (let x = 20; x <= 200; x += 20) pts.push({ lat: LAT + 200 / 110574, lng: LNG + x / k });
    const ins = pb(pts, 300, [[0, 'Jalan Raya Bogor']]);
    expect(ins.map((i) => i.text)).toEqual(['Jalan lurus di Jalan Raya Bogor', 'Belok kanan untuk tetap di Jalan Raya Bogor', 'Sampai di tujuan']);
  });
});
