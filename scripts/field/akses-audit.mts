/**
 * M-F142: do motor routes use roads OpenStreetMap closes or restricts for motorcycles, or pass barriers? (Valhalla reads
 * these tags per direction; Breeva's pilot graph comes from the walking network without them.) Same routes as the one-way
 * audit (satu-arah-audit.mts: one-way mask, school zone, 200 random pairs 1.5-6 km at 07.00 with the same seed, the 06.45
 * demo links). Each route edge is sampled every 15 m along its shape; a sample within 8 m of a restricted way running
 * along it (within 30 degrees; motorways, footways and paths skipped: never motor edges, but beside or across them) counts its
 * metres by class (tertutup, privat = destination only, tol); privat metres more than 500 m from both trip ends are
 * reported apart (through traffic). Barrier nodes (akses_osm.py classes) within 1.5 m of the route line (a node of the way itself) are counted.
 *   pnpm exec tsx scripts/field/akses-audit.mts --name kota_bogor --masker 1
 * Reads D:/breeva-ml-data/field/osm/<name>_akses.json; writes <field>/graphs/<geometry>/akses_<name>.json; prints it.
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

const lat0 = g.nodeLat(0), mx = 111320 * Math.cos((lat0 * Math.PI) / 180), my = 110574;
const X = (lon: number) => lon * mx, Y = (lat: number) => lat * my;
type Seg = { ax: number; ay: number; bx: number; by: number; id: number; kelas: string };
const akses = JSON.parse(readFileSync(`D:/breeva-ml-data/field/osm/${name}_akses.json`, 'utf8')) as {
  jalan: Array<{ id: number; hw: string; kelas: string; tag?: Record<string, string>; koord: [number, number][] }>;
  penghalang: Array<{ id: number; jenis: string; kelas: string; lon: number; lat: number }>;
};
const CELL = 50;
// --dekat: metres from a restricted way that count (8 = upper bound with parallel lanes; 3 = on the way itself, as the mask)
const DEKAT_JALAN = Number(arg('dekat', '8'));
const sel = (x: number, y: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
const grid = new Map<string, Seg[]>();
// motor routes never use these (the graph has no motorways; footways, paths, steps and cycleways are closed to motors in
// cost.ts), but they run beside or across real roads: matching them would count the road next to a toll road or a sidewalk
const BUKAN_JALAN_MOTOR = new Set(['motorway', 'motorway_link', 'footway', 'path', 'steps', 'pedestrian', 'cycleway', 'corridor', 'bridleway']);
for (const w of akses.jalan) {
  if (BUKAN_JALAN_MOTOR.has(w.hw)) continue;
  // a toll road under construction (Jalan Tol Lingkar Luar Bogor) is a motorway beside the old road, not on it
  if (w.hw === 'construction' && (w.tag?.toll === 'yes' || /Tol/.test(w.tag?.name ?? ''))) continue;
  for (let i = 0; i + 1 < w.koord.length; i++) {
    const s: Seg = { ax: X(w.koord[i][0]), ay: Y(w.koord[i][1]), bx: X(w.koord[i + 1][0]), by: Y(w.koord[i + 1][1]), id: w.id, kelas: w.kelas };
    const n = Math.max(1, Math.ceil(Math.hypot(s.bx - s.ax, s.by - s.ay) / CELL));
    const seen = new Set<string>();
    for (let j = 0; j <= n; j++) {
      const kk = sel(s.ax + ((s.bx - s.ax) * j) / n, s.ay + ((s.by - s.ay) * j) / n);
      if (seen.has(kk)) continue;
      seen.add(kk);
      (grid.get(kk) ?? grid.set(kk, []).get(kk)!).push(s);
    }
  }
}
const gridP = new Map<string, Array<{ x: number; y: number; id: number; jenis: string; kelas: string }>>();
for (const p of akses.penghalang) {
  const q = { x: X(p.lon), y: Y(p.lat), id: p.id, jenis: p.jenis, kelas: p.kelas };
  const kk = sel(q.x, q.y);
  (gridP.get(kk) ?? gridP.set(kk, []).get(kk)!).push(q);
}
const jarakSeg = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};
const URUT: Record<string, number> = { tertutup: 3, tol: 2, privat: 1 };

type Periksa = { tertutup: number; tertutupTengah: number; privat: number; privatTengah: number; tol: number; penghalang: number; penghalangTengah: number; gerbang: number; contohJalan: Set<number>; contohPenghalang: Set<string> };
function periksa(nodes: number[], edges: number[]): Periksa {
  const r: Periksa = { tertutup: 0, tertutupTengah: 0, privat: 0, privatTengah: 0, tol: 0, penghalang: 0, penghalangTengah: 0, gerbang: 0, contohJalan: new Set(), contohPenghalang: new Set() };
  const titik: Array<[number, number]> = [];
  edges.forEach((e, i) => { for (const [lon, lat] of g.edgeCoords(e, nodes[i])) titik.push([X(lon), Y(lat)]); });
  let total = 0;
  for (let k = 0; k + 1 < titik.length; k++) total += Math.hypot(titik[k + 1][0] - titik[k][0], titik[k + 1][1] - titik[k][1]);
  let jalan = 0;
  const lewat = new Set<number>();
  for (let k = 0; k + 1 < titik.length; k++) {
    const [ax, ay] = titik[k], [bx, by] = titik[k + 1];
    const L = Math.hypot(bx - ax, by - ay);
    if (L < 0.5) continue;
    for (let d = Math.min(7.5, L / 2); d < L; d += 15) {
      const f = d / L, px = ax + f * (bx - ax), py = ay + f * (by - ay);
      let kelas: string | null = null, id = 0;
      for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) {
        for (const s of grid.get(`${Math.floor(px / CELL) + gx},${Math.floor(py / CELL) + gy}`) ?? []) {
          if (jarakSeg(px, py, s.ax, s.ay, s.bx, s.by) > DEKAT_JALAN) continue;
          // the same road runs along the route (either direction, within 30 degrees), not a way that only crosses it
          const sl = Math.hypot(s.bx - s.ax, s.by - s.ay);
          if (sl < 1 || Math.abs(((bx - ax) * (s.bx - s.ax) + (by - ay) * (s.by - s.ay)) / (L * sl)) < 0.866) continue;
          if (!kelas || URUT[s.kelas] > URUT[kelas]) { kelas = s.kelas; id = s.id; } // strictest class wins
        }
      }
      const m = Math.min(15, L);
      const tengah = jalan + d > 500 && total - (jalan + d) > 500; // more than 500 m from both trip ends
      if (kelas === 'tertutup') { r.tertutup += m; if (tengah) r.tertutupTengah += m; }
      else if (kelas === 'tol') r.tol += m;
      else if (kelas === 'privat') { r.privat += m; if (tengah) r.privatTengah += m; }
      if (kelas && kelas !== 'privat') r.contohJalan.add(id);
    }
    // barriers within 4 m of this piece of the line, each counted once per route
    const x0 = Math.floor(Math.min(ax, bx) / CELL), x1 = Math.floor(Math.max(ax, bx) / CELL);
    const y0 = Math.floor(Math.min(ay, by) / CELL), y1 = Math.floor(Math.max(ay, by) / CELL);
    for (let gx = x0 - 1; gx <= x1 + 1; gx++) for (let gy = y0 - 1; gy <= y1 + 1; gy++) {
      for (const p of gridP.get(`${gx},${gy}`) ?? []) {
        if (lewat.has(p.id) || jarakSeg(p.x, p.y, ax, ay, bx, by) > 1.5) continue; // on the line: a barrier is a node of the way
        lewat.add(p.id);
        if (p.kelas === 'tertutup') { r.penghalang++; if (jalan > 500 && total - jalan > 500) { r.penghalangTengah++; r.contohPenghalang.add(`${p.jenis}:${p.id}`); } } else r.gerbang++;
      }
    }
    jalan += L;
  }
  return r;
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
const rute = (s: number, t: number, at: number) => {
  const r = motorRouteAt(route, g, 'motor', s, t, { no2, harga: hh, satuArah: masker }, sz, at);
  return r ? { p: periksa(r.route.nodes, r.route.edges), km: r.route.lengthM / 1000 } : null;
};
const bulat = (p: Periksa) => ({ m_tertutup: Math.round(p.tertutup), m_tertutup_tengah: Math.round(p.tertutupTengah), m_tol: Math.round(p.tol), m_privat: Math.round(p.privat), m_privat_tengah: Math.round(p.privatTengah),
  penghalang: p.penghalang, penghalang_tengah: p.penghalangTengah, gerbang: p.gerbang, jalan: [...p.contohJalan].slice(0, 4), penghalang_contoh: [...p.contohPenghalang].slice(0, 4) });

const laporan: Record<string, unknown> = { name, run: man.run, masker: pakaiMasker, jalan_osm: akses.jalan.length, penghalang_osm: akses.penghalang.length };
const PERAGAAN: Record<string, Array<[number, number, number, number]>> = {
  kota_bogor: [[-6.5683, 106.77044, -6.54559, 106.78964], [-6.55411, 106.74508, -6.54444, 106.77106]],
  badung_denpasar: [[-8.66255, 115.23753, -8.66111, 115.2092]],
};
laporan.peragaan = (PERAGAAN[name] ?? []).map(([a, b, c, d]) => {
  const r = rute(terdekat(a, b), terdekat(c, d), pukul(6, 45));
  return r ? { dari: [a, b], ke: [c, d], km: Number(r.km.toFixed(2)), ...bulat(r.p) } : 'tanpa rute';
});
let a = 20261202 >>> 0;
const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let trips = 0, gagal = 0, km = 0;
const jumlah = { tertutup: 0, tertutupTengah: 0, tol: 0, privat: 0, privatTengah: 0, penghalang: 0, penghalangTengah: 0, gerbang: 0 };
const rutePunya = { tertutup20: 0, tertutupTengah20: 0, tol20: 0, privatTengah100: 0, penghalang: 0, penghalangTengah: 0 };
const contoh: unknown[] = [];
while (trips < 200) {
  const s = Math.floor(rnd() * g.n), t = Math.floor(rnd() * g.n);
  const d = Math.hypot((g.nodeLon(t) - g.nodeLon(s)) * 110000, (g.nodeLat(t) - g.nodeLat(s)) * 110574);
  if (d < 1500 || d > 6000 || !motorNode(g, s) || !motorNode(g, t)) continue;
  const r = rute(s, t, pukul(7));
  if (!r) { gagal++; continue; }
  trips++;
  km += r.km;
  const p = r.p;
  jumlah.tertutup += p.tertutup; jumlah.tertutupTengah += p.tertutupTengah; jumlah.tol += p.tol; jumlah.privat += p.privat; jumlah.privatTengah += p.privatTengah; jumlah.penghalang += p.penghalang; jumlah.penghalangTengah += p.penghalangTengah; jumlah.gerbang += p.gerbang;
  if (p.tertutup > 20) rutePunya.tertutup20++;
  if (p.tertutupTengah > 20) rutePunya.tertutupTengah20++;
  if (p.penghalangTengah > 0) rutePunya.penghalangTengah++;
  if (p.tol > 20) rutePunya.tol20++;
  if (p.privatTengah > 100) rutePunya.privatTengah100++;
  if (p.penghalang > 0) rutePunya.penghalang++;
  if ((p.tertutupTengah > 20 || p.tol > 20 || p.penghalangTengah > 0) && contoh.length < 8) contoh.push({ dari: [g.nodeLat(s), g.nodeLon(s)], ke: [g.nodeLat(t), g.nodeLon(t)], ...bulat(p) });
}
laporan.acak_200 = {
  rute: trips, tanpa_rute: gagal, km_total: Math.round(km),
  meter: { tertutup: Math.round(jumlah.tertutup), tertutup_tengah: Math.round(jumlah.tertutupTengah), tol: Math.round(jumlah.tol), privat: Math.round(jumlah.privat), privat_tengah: Math.round(jumlah.privatTengah) },
  penghalang_dilewati: jumlah.penghalang, penghalang_tengah: jumlah.penghalangTengah, gerbang_dilewati: jumlah.gerbang,
  rute_dengan: { tertutup_lebih_20m: rutePunya.tertutup20, tertutup_tengah_lebih_20m: rutePunya.tertutupTengah20, tol_lebih_20m: rutePunya.tol20, privat_tengah_lebih_100m: rutePunya.privatTengah100, penghalang: rutePunya.penghalang, penghalang_tengah: rutePunya.penghalangTengah },
  contoh,
};
laporan.at = new Date().toISOString();
writeFileSync(join(root, 'graphs', man.geometry, `akses_${name}_d${DEKAT_JALAN}.json`), JSON.stringify(laporan, null, 1));
console.log(JSON.stringify(laporan));
