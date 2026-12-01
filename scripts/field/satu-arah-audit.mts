/**
 * M-F119: do motor routes drive against one-way roads? The motor router uses the walking graph, where every road is stored
 * in both directions. Each step of a route (node to node) is compared with the one-way roads of OpenStreetMap
 * (D:/breeva-ml-data/field/osm/<name>_satu_arah.json, from .claude-loop satu_arah_osm.py): a one-way segment within 8 m of
 * the step's midpoint whose direction is within 30 degrees of the step is the same way; within 30 degrees of the opposite
 * is a step against the one-way.
 *   pnpm exec tsx scripts/field/satu-arah-audit.mts [--name kota_bogor] [--field D:/breeva-ml-data/field]
 * Writes <field>/graphs/<geometry>/satu_arah_<name>.json; prints a summary.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WalkGraph } from '../../src/lib/route/walkGraph.js';
import { route } from '../../src/lib/route/router.js';
import { motorNode } from '../../src/lib/route/cost.js';
import { HargaIndex } from '../../src/lib/field/harga.js';
import { motorRouteAt, schoolEdges, type SchoolFile } from '../../src/lib/route/schoolZone.js';
import { decodeCell } from './cells.js';
import { bacaSatuArah } from '../../src/lib/route/satuArah.js';

const arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const name = arg('name', 'kota_bogor');
const root = arg('field', 'D:/breeva-ml-data/field');
const man = JSON.parse(readFileSync(join(root, 'v', name, 'manifest.json'), 'utf8')) as { run: string; cells: number[]; geometry: string };
const g = new WalkGraph(new Uint8Array(readFileSync(join(root, 'graphs', man.geometry, `${name}.bin`))));
const harga = new HargaIndex(new Uint8Array(readFileSync(join(root, 'harga', man.geometry, 'client', `${name}.bin`))));
const cells = new Map<number, ReturnType<typeof decodeCell>>();
for (const c of man.cells) cells.set(c, decodeCell(new Uint8Array(readFileSync(join(root, 'v', name, man.run, `${c}.bin`)))));
const no2 = new Float64Array(g.m).fill(Number.NaN), hh = new Float64Array(g.m).fill(Number.NaN);
for (let e = 0; e < g.m; e++) {
  const r = g.road(e);
  if (!r) continue;
  const v = cells.get(r.c)?.[r.i];
  if (v) no2[e] = v.no2;
  const h = harga.value(r.c, r.i);
  if (h != null) hh[e] = h;
}
const sf = JSON.parse(readFileSync(join(root, 'graphs', man.geometry, `${name}_schools.json`), 'utf8')) as SchoolFile;
const edgeSchool = schoolEdges(g, sf.points, sf.radius_m);
// --masker 1: route with the one-way mask the app now loads (M-F120); the check is the same either way
const pakaiMasker = arg('masker', '0') === '1';
const masker = pakaiMasker ? bacaSatuArah(new Uint8Array(readFileSync(join(root, 'graphs', man.geometry, `${name}_satu_arah.bin`))), g.m) : null;
if (pakaiMasker && !masker) throw new Error('mask file does not belong to this graph');

// one-way segments in metres around the region centre, indexed on a 50 m grid
const lat0 = g.nodeLat(0), mx = 111320 * Math.cos((lat0 * Math.PI) / 180), my = 110574;
const X = (lon: number) => lon * mx, Y = (lat: number) => lat * my;
type Seg = { ax: number; ay: number; bx: number; by: number; id: number; hw: string; awal: boolean; akhir: boolean };
const ways = JSON.parse(readFileSync(`D:/breeva-ml-data/field/osm/${name}_satu_arah.json`, 'utf8')) as Array<{ id: number; hw: string; arah: number; koord: [number, number][] }>;
const grid = new Map<string, Seg[]>();
const CELL = 50;
const key = (x: number, y: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
for (const w of ways) {
  const k = w.arah < 0 ? [...w.koord].reverse() : w.koord;
  for (let i = 0; i + 1 < k.length; i++) {
    const s: Seg = { ax: X(k[i][0]), ay: Y(k[i][1]), bx: X(k[i + 1][0]), by: Y(k[i + 1][1]), id: w.id, hw: w.hw, awal: i === 0, akhir: i + 2 === k.length };
    const n = Math.max(1, Math.ceil(Math.hypot(s.bx - s.ax, s.by - s.ay) / CELL));
    const seen = new Set<string>();
    for (let j = 0; j <= n; j++) {
      const kk = key(s.ax + ((s.bx - s.ax) * j) / n, s.ay + ((s.by - s.ay) * j) / n);
      if (seen.has(kk)) continue;
      seen.add(kk);
      (grid.get(kk) ?? grid.set(kk, []).get(kk)!).push(s);
    }
  }
}
/** as the mask builder: beyond the way's own start or end is not on the one-way */
const jarakSeg = (px: number, py: number, s: Seg) => {
  const dx = s.bx - s.ax, dy = s.by - s.ay, L2 = dx * dx + dy * dy;
  const t0 = L2 > 0 ? ((px - s.ax) * dx + (py - s.ay) * dy) / L2 : 0;
  if ((s.awal && t0 < 0) || (s.akhir && t0 > 1)) return Infinity;
  const t = Math.max(0, Math.min(1, t0));
  return Math.hypot(px - (s.ax + t * dx), py - (s.ay + t * dy));
};

/** metres of the route that run against a one-way road: every edge sampled along its own shape every 15 m, a sample
 * within 12 m of an opposite one-way segment (and of no same-way one) counts its 15 m (the mask builder's rule) */
function lawan(nodes: number[], edges: number[]): { m: number; ways: Set<number> } {
  let m = 0;
  const ws = new Set<number>();
  edges.forEach((e, i) => {
    const c = g.edgeCoords(e, nodes[i]).map(([lon, lat]) => [X(lon), Y(lat)]);
    for (let k = 0; k + 1 < c.length; k++) {
      const [ax, ay] = c[k], [bx, by] = c[k + 1];
      const L = Math.hypot(bx - ax, by - ay);
      if (L < 1) continue;
      for (let d = Math.min(7.5, L / 2); d < L; d += 15) {
        const f = d / L, px = ax + f * (bx - ax), py = ay + f * (by - ay);
        let sama = false, salah: Seg | null = null;
        for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) {
          for (const s of grid.get(`${Math.floor(px / CELL) + gx},${Math.floor(py / CELL) + gy}`) ?? []) {
            if (jarakSeg(px, py, s) > 12) continue;
            const sl = Math.hypot(s.bx - s.ax, s.by - s.ay);
            if (sl < 1) continue;
            const cos = ((bx - ax) * (s.bx - s.ax) + (by - ay) * (s.by - s.ay)) / (L * sl);
            if (cos > 0.866) sama = true; else if (cos < -0.866) salah = s;
          }
        }
        if (salah && !sama) { m += Math.min(15, L); ws.add(salah.id); }
      }
    }
  });
  return { m, ways: ws };
}

function terdekat(lat: number, lng: number): number {
  let best = -1, bd = Infinity;
  for (let u = 0; u < g.n; u++) {
    if (!motorNode(g, u)) continue;
    const d = (g.nodeLat(u) - lat) ** 2 + ((g.nodeLon(u) - lng) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < bd) { bd = d; best = u; }
  }
  return best;
}
const pukul = (h: number, m = 0) => Date.UTC(2026, 11, 2, h - sf.tz, m);
const sz = { file: sf, edgeSchool };
type Hasil = { m: number; ways: Set<number>; km: number; cadanganM: number };
const rute = (s: number, t: number, at: number): Hasil | null => {
  const r = motorRouteAt(route, g, 'motor', s, t, { no2, harga: hh, satuArah: masker }, sz, at);
  if (!r) return null;
  const l = lawan(r.route.nodes, r.route.edges);
  return { ...l, km: r.route.lengthM / 1000, cadanganM: r.melawanArahM };
};

const laporan: Record<string, unknown> = { name, run: man.run, jalan_satu_arah: ways.length, masker: pakaiMasker };
// the motor demo links of the presenter's script (naskah_dan_tanya_jawab.md), departing 06.45
const PERAGAAN: Record<string, Array<[number, number, number, number]>> = {
  kota_bogor: [[-6.5683, 106.77044, -6.54559, 106.78964], [-6.55411, 106.74508, -6.54444, 106.77106]],
  badung_denpasar: [[-8.66255, 115.23753, -8.66111, 115.2092]],
};
const peragaan = (PERAGAAN[name] ?? []).map(([a, b, c, d]) => {
  const r = rute(terdekat(a, b), terdekat(c, d), pukul(6, 45));
  return r ? { dari: [a, b], ke: [c, d], km: Number(r.km.toFixed(2)), meter_melawan_arah: Math.round(r.m), meter_cadangan: r.cadanganM, jalan: [...r.ways] } : 'tanpa rute';
});
if (peragaan.length) laporan.peragaan_motor_0645 = peragaan[0];
laporan.peragaan_semua = peragaan;
let a = 20261202 >>> 0;
const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let trips = 0, langgar = 0, meter = 0, km = 0, gagal = 0, cadangan = 0, cadanganM = 0;
// the start and end of each example, to see whether the wrong-way metres sit at a trip's ends (parking lots) or mid-route
const contoh: Array<{ meter: number; jalan: number[]; dari: [number, number]; ke: [number, number] }> = [];
const semuaJalan = new Map<number, number>();
while (trips < 200) {
  const s = Math.floor(rnd() * g.n), t = Math.floor(rnd() * g.n);
  const d = Math.hypot((g.nodeLon(t) - g.nodeLon(s)) * 110000, (g.nodeLat(t) - g.nodeLat(s)) * 110574);
  if (d < 1500 || d > 6000 || !motorNode(g, s) || !motorNode(g, t)) continue;
  const r = rute(s, t, pukul(7));
  if (!r) { gagal++; continue; }
  trips++;
  km += r.km;
  if (r.cadanganM > 0) { cadangan++; cadanganM += r.cadanganM; }
  if (r.m > 20) { langgar++; meter += r.m; if (contoh.length < 5) contoh.push({ meter: Math.round(r.m), jalan: [...r.ways].slice(0, 4), dari: [g.nodeLat(s), g.nodeLon(s)], ke: [g.nodeLat(t), g.nodeLon(t)] }); }
  for (const w of r.ways) semuaJalan.set(w, (semuaJalan.get(w) ?? 0) + 1);
}
laporan.acak_200 = {
  rute: trips, tanpa_rute: gagal, rute_cadangan_melawan_arah: cadangan, meter_cadangan: cadanganM, rute_melawan_arah_lebih_20m: langgar, persen: Number(((100 * langgar) / trips).toFixed(1)),
  meter_melawan_arah_total: Math.round(meter), km_rute_total: Math.round(km), contoh,
  jalan_paling_sering: [...semuaJalan.entries()].sort((p, q) => q[1] - p[1]).slice(0, 8).map(([id, n]) => ({ osm_way: id, rute: n })),
};
laporan.at = new Date().toISOString();
writeFileSync(join(root, 'graphs', man.geometry, `satu_arah_${name}${pakaiMasker ? '_masker' : ''}.json`), JSON.stringify(laporan, null, 1));
console.log(JSON.stringify(laporan));
