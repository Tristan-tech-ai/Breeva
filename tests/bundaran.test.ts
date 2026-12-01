import { describe, expect, it } from 'vitest';
import { ruasSepanjang, type GrafRuas } from '../src/lib/route/namaJalan';
import { petunjukBelok } from '../src/lib/route/petunjuk';
import { namaJalan } from '../scripts/field/nama-jalan.mts';
import type { Coordinate } from '../src/types';

// M-D23: roundabouts in the turn-by-turn directions. OSM ways tagged junction=roundabout|circular mark pack roads
// (nama-jalan.mts --bundaran); the worker counts the exits passed by the rules of the mode; petunjuk.ts says
// "Di bundaran, ambil keluar ke-N ke <jalan>" instead of a turn at every bend of the circle.

/** A ring of 4 nodes (0-3) with a spoke road at each (4-7); directed edges in CSR order. */
function cincin() {
  const pairs: Array<[number, number, boolean]> = [];
  for (let r = 0; r < 4; r++) {
    pairs.push([r, (r + 1) % 4, true], [(r + 1) % 4, r, true]); // ring both ways (the test does not need one-way)
    pairs.push([r, 4 + r, false], [4 + r, r, false]);
  }
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const off = new Array<number>(9).fill(0);
  for (const [u] of pairs) off[u + 1]++;
  for (let u = 0; u < 8; u++) off[u + 1] += off[u];
  const target = pairs.map((p) => p[1]);
  const bundar = pairs.map((p) => (p[2] ? 1 : 0));
  const edge = (u: number, v: number) => pairs.findIndex((p) => p[0] === u && p[1] === v);
  const g: GrafRuas = { off, target, titik: () => 2 };
  return { g, bundar, edge, pairs };
}

describe('roundabout stretches along a route (M-D23)', () => {
  const { g, bundar, edge, pairs } = cincin();
  // in at spoke 4 -> ring 0 -> 1 -> 2 -> out along spoke 6
  const edges = [edge(4, 0), edge(0, 1), edge(1, 2), edge(2, 6)];
  const nodes = [4, 0, 1, 2, 6];
  const nama = pairs.map((p) => (p[0] === 4 || p[1] === 4 ? 1 : p[0] === 6 || p[1] === 6 ? 2 : 0));
  const daftar = ['', 'Jalan Pajajaran', 'Jalan Otista'];

  it('counts the exits passed inside the roundabout: the second exit', () => {
    const r = ruasSepanjang(edges, nodes, g, nama, daftar, bundar);
    expect(r).toEqual([[0, 'Jalan Pajajaran'], [1, '', 2], [3, 'Jalan Otista']]);
  });

  it('an exit the traveller may not take (a one-way road into the roundabout) is not counted', () => {
    const r = ruasSepanjang(edges, nodes, g, nama, daftar, bundar, (e) => !(pairs[e][0] === 1 && pairs[e][1] === 5));
    expect(r[1]).toEqual([1, '', 1]);
  });

  it('a route that ends on the roundabout says only that it enters it (exit 0)', () => {
    const r = ruasSepanjang(edges.slice(0, 3), nodes.slice(0, 4), g, nama, daftar, bundar);
    expect(r[r.length - 1]).toEqual([1, '', 0]);
  });

  it('without roundabout data the stretches are the street names only, as before (M-D22)', () => {
    expect(ruasSepanjang(edges, nodes, g, nama, daftar, null)).toEqual([[0, 'Jalan Pajajaran'], [1, ''], [3, 'Jalan Otista']]);
  });
});

describe('directions at a roundabout (M-D23)', () => {
  // metres east (x) and north (y) of a point in Kota Bogor
  const LAT = -6.6, LNG = 106.8;
  const p = (x: number, y: number): Coordinate => ({ lat: LAT + y / 110574, lng: LNG + x / (111320 * Math.cos((LAT * Math.PI) / 180)) });
  const pts: Coordinate[] = [];
  for (let y = -150; y <= -20; y += 10) pts.push(p(0, y));
  const masuk = pts.length - 1;
  // half way round a circle of 20 m radius, clockwise from the south (Indonesia keeps left)
  for (let a = 1; a <= 12; a++) { const t = -Math.PI / 2 - (a * Math.PI) / 12; pts.push(p(20 * Math.cos(t), 20 * Math.sin(t))); }
  const keluar = pts.length - 1;
  for (let y = 30; y <= 160; y += 10) pts.push(p(0, y));

  it('is one step, "ambil keluar ke-2", with no turn for each bend of the circle', () => {
    const ins = petunjukBelok(pts, 300, [[0, 'Jalan Pajajaran'], [masuk, '', 2], [keluar, 'Jalan Otista']]);
    expect(ins.map((i) => i.text)).toEqual(['Jalan lurus di Jalan Pajajaran', 'Di bundaran, ambil keluar ke-2 ke Jalan Otista', 'Sampai di tujuan']);
    expect(ins[1].type).toBe(7);
    expect(ins[1].waypoint_index).toBe(masuk);
  });

  it('without the roundabout the same line reads as turns (the old behaviour)', () => {
    const ins = petunjukBelok(pts, 300, [[0, 'Jalan Pajajaran'], [keluar, 'Jalan Otista']]);
    expect(ins.length).toBeGreaterThan(3);
    expect(ins.some((i) => i.type === 7)).toBe(false);
  });
});

describe('the names file lists the roundabout roads (nama-jalan.mts --bundaran)', () => {
  it('marks pack roads whose OSM way is a roundabout, by cell and road index', () => {
    const cols: Record<string, ArrayLike<number>> = { c: Uint16Array.from([5, 5, 9]), i: Uint32Array.from([0, 1, 0]), osm_way_id: Float64Array.from([111, 222, 222]) };
    const pack = { n: 3, col: (n: string) => cols[n] as never, str: (_: string, k: number) => ['Jalan A', '', 'Jalan B'][k] };
    const f = namaJalan(pack as never, 'uji', new Set([222]));
    expect(f.bundar).toEqual({ '5': [1], '9': [0] });
    expect(namaJalan(pack as never, 'uji').bundar).toBeUndefined();
  });
});
