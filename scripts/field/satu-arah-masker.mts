/**
 * M-F120: the directed edges of a field region's route graph a motor vehicle may not take, because they run against a
 * one-way road of OpenStreetMap (oneway=yes/-1, roundabouts, motorways; D:/breeva-ml-data/field/osm/<name>_satu_arah.json).
 * The graph was built from the osmnx walking network, where every road goes both ways (M-F119: 186 of 200 motor routes in
 * Kota Bogor drove against a one-way). Every motor edge is sampled along its own shape every 15 m; a sample within 12 m
 * of a one-way segment pointing the opposite way (and of none pointing the same way) counts against; an edge with any
 * sample against (--min, default 1) is closed to motors: a short one-way stub on a long edge still forbids that direction. Walking is not affected.
 * M-F143 (--akses 1, Tristan 2 Des "harus nol", as Valhalla reads access per direction): edges are also closed to motors,
 * both ways, when they lie on a road OpenStreetMap closes to motorcycles (access/vehicle/motor_vehicle/motorcycle=no,
 * highway=construction; akses_osm.py, D:/breeva-ml-data/field/osm/<name>_akses.json): half or more of the edge's 15 m
 * samples within 3 m of such a way and running along it (within 30 degrees). 3 m, not 12: the graph's edges come from the
 * same OSM ways, so an edge on the restricted way sits on it, while a parallel service lane sits several metres away. An
 * edge whose line passes within 1.5 m of a barrier node that closes motor vehicles (bollard, block, chain, kissing_gate,
 * motorcycle_barrier, stile, turnstile, wall, fence, ...; a gate only with access=no) is closed too. Private gates stay
 * open (destination access, Valhalla gives them a penalty, not a ban).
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
// M-F143: OSM access restrictions (see the header)
const pakaiAkses = arg('akses', '0') === '1';
// --penghalang 0: roads only, barrier nodes left open (to measure which part closes a trip)
const pakaiPenghalang = arg('penghalang', '1') === '1';
let tutupAkses = 0, tutupPenghalang = 0;
if (pakaiAkses) {
  const akses = JSON.parse(readFileSync(`D:/breeva-ml-data/field/osm/${name}_akses.json`, 'utf8')) as {
    jalan: Array<{ hw: string; kelas: string; tag?: Record<string, string>; koord: [number, number][] }>;
    penghalang: Array<{ jenis: string; akses?: string; lon: number; lat: number }>;
  };
  const BUKAN = new Set(['motorway', 'motorway_link', 'footway', 'path', 'steps', 'pedestrian', 'cycleway', 'corridor', 'bridleway']);
  type SegA = { ax: number; ay: number; bx: number; by: number };
  const gridA = new Map<string, SegA[]>();
  for (const w of akses.jalan) {
    if (w.kelas !== 'tertutup' || BUKAN.has(w.hw)) continue;
    if (w.hw === 'construction' && (w.tag?.toll === 'yes' || /\bTol\b/.test(w.tag?.name ?? ''))) continue;
    for (let i = 0; i + 1 < w.koord.length; i++) {
      const sa = { ax: w.koord[i][0] * mx, ay: w.koord[i][1] * my, bx: w.koord[i + 1][0] * mx, by: w.koord[i + 1][1] * my };
      const n = Math.max(1, Math.ceil(Math.hypot(sa.bx - sa.ax, sa.by - sa.ay) / CELL));
      const seen = new Set<string>();
      for (let j = 0; j <= n; j++) {
        const key = kk(sa.ax + ((sa.bx - sa.ax) * j) / n, sa.ay + ((sa.by - sa.ay) * j) / n);
        if (seen.has(key)) continue;
        seen.add(key);
        (gridA.get(key) ?? gridA.set(key, []).get(key)!).push(sa);
      }
    }
  }
  const TUTUP_NODE = new Set(['bollard', 'block', 'chain', 'kissing_gate', 'motorcycle_barrier', 'cycle_barrier', 'stile', 'turnstile',
    'full-height_turnstile', 'wall', 'fence', 'jersey_barrier', 'debris', 'log', 'planter', 'rope', 'bar']);
  const gridP = new Map<string, Array<{ x: number; y: number }>>();
  for (const b of akses.penghalang) {
    const menutup = pakaiPenghalang && (TUTUP_NODE.has(b.jenis) || (b.akses === 'no' && /gate/.test(b.jenis)));
    if (!menutup) continue;
    const q = { x: b.lon * mx, y: b.lat * my };
    const key = kk(q.x, q.y);
    (gridP.get(key) ?? gridP.set(key, []).get(key)!).push(q);
  }
  const jarakPolos = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };
  const sudah = new Set(tutup);
  for (let u = 0; u < g.n; u++) {
    for (let e = g.off[u]; e < g.off[u + 1]; e++) {
      if (!motorAllowedClass(g, e) || sudah.has(e)) continue;
      const c = g.edgeCoords(e, u).map(([lon, lat]) => [lon * mx, lat * my]);
      let kena = 0, sampel = 0, penghalang = false;
      for (let i = 0; i + 1 < c.length; i++) {
        const [ax, ay] = c[i], [bx, by] = c[i + 1];
        const L = Math.hypot(bx - ax, by - ay);
        if (L < 0.5) continue;
        for (let d = Math.min(LANGKAH / 2, L / 2); d < L; d += LANGKAH) {
          const px = ax + (d / L) * (bx - ax), py = ay + (d / L) * (by - ay);
          sampel++;
          let hit = false;
          for (let gx = -1; gx <= 1 && !hit; gx++) for (let gy = -1; gy <= 1 && !hit; gy++) {
            for (const sa of gridA.get(`${Math.floor(px / CELL) + gx},${Math.floor(py / CELL) + gy}`) ?? []) {
              if (jarakPolos(px, py, sa.ax, sa.ay, sa.bx, sa.by) > 3) continue;
              const sl = Math.hypot(sa.bx - sa.ax, sa.by - sa.ay);
              if (sl < 0.5) continue;
              if (Math.abs(((bx - ax) * (sa.bx - sa.ax) + (by - ay) * (sa.by - sa.ay)) / (L * sl)) >= 0.866) { hit = true; break; }
            }
          }
          if (hit) kena++;
        }
        if (!penghalang) {
          const x0 = Math.floor(Math.min(ax, bx) / CELL), x1 = Math.floor(Math.max(ax, bx) / CELL);
          const y0 = Math.floor(Math.min(ay, by) / CELL), y1 = Math.floor(Math.max(ay, by) / CELL);
          for (let gx = x0 - 1; gx <= x1 + 1 && !penghalang; gx++) for (let gy = y0 - 1; gy <= y1 + 1 && !penghalang; gy++) {
            for (const q of gridP.get(`${gx},${gy}`) ?? []) if (jarakPolos(q.x, q.y, ax, ay, bx, by) <= 1.5) { penghalang = true; break; }
          }
        }
      }
      if (sampel > 0 && kena * 2 >= sampel) { tutup.push(e); sudah.add(e); tutupAkses++; }
      else if (penghalang) { tutup.push(e); sudah.add(e); tutupPenghalang++; }
    }
  }
}
const out = join(root, 'graphs', man.geometry, `${name}_satu_arah.bin`);
writeFileSync(out, tulisSatuArah(g.m, tutup));
console.log(JSON.stringify({ name, jalan_satu_arah_osm: ways.length, ruas_motor_diperiksa: diperiksa, ruas_ditutup_untuk_motor: tutup.length,
  ditutup_akses: tutupAkses, ditutup_penghalang: tutupPenghalang, berkas: out }));
