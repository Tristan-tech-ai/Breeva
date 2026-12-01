/**
 * M-F120: the directed edges of a field region's route graph a motor vehicle may not take, because they run against a
 * one-way road of OpenStreetMap (oneway=yes/-1, roundabouts, motorways; D:/breeva-ml-data/field/osm/<name>_satu_arah.json).
 * The graph was built from the osmnx walking network, where every road goes both ways (M-F119: 186 of 200 motor routes in
 * Kota Bogor drove against a one-way). Every motor edge is sampled along its own shape every 15 m; a sample within 12 m
 * of a one-way segment pointing the opposite way (and of none pointing the same way) counts against; an edge with any
 * sample against (--min, default 1) is closed to motors: a short one-way stub on a long edge still forbids that direction. Walking is not affected.
 *   pnpm exec tsx scripts/field/satu-arah-masker.mts [--name kota_bogor] [--field D:/breeva-ml-data/field]
 * Writes <field>/graphs/<geometry>/<name>_satu_arah.bin: 'BSA1', uint32 m (edges of the graph), uint32 count, uint32 edges.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WalkGraph } from '../../src/lib/route/walkGraph.js';
import { motorAllowedClass } from '../../src/lib/route/cost.js';
import { tulisSatuArah } from '../../src/lib/route/satuArah.js';

const arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const name = arg('name', 'kota_bogor');
const root = arg('field', 'D:/breeva-ml-data/field');
const man = JSON.parse(readFileSync(join(root, 'v', name, 'manifest.json'), 'utf8')) as { geometry: string };
const g = new WalkGraph(new Uint8Array(readFileSync(join(root, 'graphs', man.geometry, `${name}.bin`))));
if (!g.hasShapes) throw new Error('the graph file has no edge shapes');

const lat0 = g.nodeLat(0), mx = 111320 * Math.cos((lat0 * Math.PI) / 180), my = 110574;
type Seg = { ax: number; ay: number; bx: number; by: number; awal: boolean; akhir: boolean };
const ways = JSON.parse(readFileSync(`D:/breeva-ml-data/field/osm/${name}_satu_arah.json`, 'utf8')) as Array<{ arah: number; koord: [number, number][] }>;
const CELL = 50, DEKAT = 12, LANGKAH = 15, MIN_LAWAN = Number(arg('min', '1'));
const grid = new Map<string, Seg[]>();
const kk = (x: number, y: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
for (const w of ways) {
  const k = w.arah < 0 ? [...w.koord].reverse() : w.koord;
  for (let i = 0; i + 1 < k.length; i++) {
    // the first and last segment of the way: a sample that only touches the way's end (the road continuing straight across
    // the junction, Jalan Surapati Denpasar 1 Des) is not on it
    const s = { ax: k[i][0] * mx, ay: k[i][1] * my, bx: k[i + 1][0] * mx, by: k[i + 1][1] * my, awal: i === 0, akhir: i + 2 === k.length };
    const n = Math.max(1, Math.ceil(Math.hypot(s.bx - s.ax, s.by - s.ay) / CELL));
    const seen = new Set<string>();
    for (let j = 0; j <= n; j++) {
      const key = kk(s.ax + ((s.bx - s.ax) * j) / n, s.ay + ((s.by - s.ay) * j) / n);
      if (seen.has(key)) continue;
      seen.add(key);
      (grid.get(key) ?? grid.set(key, []).get(key)!).push(s);
    }
  }
}
/** distance to the segment; Infinity when the nearest point is the way's own start or end (beyond the one-way) */
const jarak = (px: number, py: number, s: Seg) => {
  const dx = s.bx - s.ax, dy = s.by - s.ay, L2 = dx * dx + dy * dy;
  const t0 = L2 > 0 ? ((px - s.ax) * dx + (py - s.ay) * dy) / L2 : 0;
  if ((s.awal && t0 < 0) || (s.akhir && t0 > 1)) return Infinity;
  const t = Math.max(0, Math.min(1, t0));
  return Math.hypot(px - (s.ax + t * dx), py - (s.ay + t * dy));
};
/** -1 against a one-way, 1 along one, 0 no one-way here */
function arahDi(px: number, py: number, dx: number, dy: number): number {
  let sama = false, lawan = false;
  const L = Math.hypot(dx, dy);
  for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) {
    for (const s of grid.get(`${Math.floor(px / CELL) + gx},${Math.floor(py / CELL) + gy}`) ?? []) {
      if (jarak(px, py, s) > DEKAT) continue;
      const sl = Math.hypot(s.bx - s.ax, s.by - s.ay);
      if (sl < 1) continue;
      const cos = (dx * (s.bx - s.ax) + dy * (s.by - s.ay)) / (L * sl);
      if (cos > 0.866) sama = true; else if (cos < -0.866) lawan = true;
    }
  }
  return sama ? 1 : lawan ? -1 : 0;
}

const tutup: number[] = [];
let diperiksa = 0;
for (let u = 0; u < g.n; u++) {
  for (let e = g.off[u]; e < g.off[u + 1]; e++) {
    if (!motorAllowedClass(g, e)) continue;
    diperiksa++;
    const c = g.edgeCoords(e, u).map(([lon, lat]) => [lon * mx, lat * my]);
    let lawan = 0, sampel = 0;
    for (let i = 0; i + 1 < c.length; i++) {
      const [ax, ay] = c[i], [bx, by] = c[i + 1];
      const L = Math.hypot(bx - ax, by - ay);
      if (L < 1) continue;
      for (let d = Math.min(LANGKAH / 2, L / 2); d < L; d += LANGKAH) {
        const f = d / L;
        const a = arahDi(ax + f * (bx - ax), ay + f * (by - ay), bx - ax, by - ay);
        sampel++;
        if (a < 0) lawan++;
      }
    }
    if (lawan >= MIN_LAWAN) tutup.push(e);
  }
}
const out = join(root, 'graphs', man.geometry, `${name}_satu_arah.bin`);
writeFileSync(out, tulisSatuArah(g.m, tutup));
console.log(JSON.stringify({ name, jalan_satu_arah_osm: ways.length, ruas_motor_diperiksa: diperiksa, ruas_ditutup_untuk_motor: tutup.length, berkas: out }));
