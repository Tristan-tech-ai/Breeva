/// <reference lib="webworker" />
/**
 * N-21: exhaust per road outside the pilot regions, computed on the phone. Reads z14 tiles of the national road
 * PMTiles (with their 8 neighbours as sources), runs the pilot kernel at the local hour with the national wind, and
 * keeps each tile's result per hour in IndexedDB so a second visit in the same hour draws at once.
 *
 * T9: also walking routes anywhere in Indonesia ({ type: 'rute' }): the tiles along the trip (lib/nasional/koridor.ts,
 * M-F02), a graph built from them (lib/nasional/grafNasional.ts), and the same route search as the pilot regions (fastest,
 * and the least exhaust within the time budget); since M-F02 also motorcycles (lib/nasional/cariNasional.ts). Replies { id, type: 'progres', selesai, total } while tiles are computed, then
 * { id, type: 'rute', routes, ms, ubin } or { id, type: 'rute', galat }.
 */
import { PMTiles } from 'pmtiles';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { decodeLines, type MvtLine } from '../lib/nasional/mvt';
import { asapUbin } from '../lib/nasional/asapRuas';
import type { WindFile } from '../lib/nasional/angin';
import { bangunGraf, simpulTerdekat } from '../lib/nasional/grafNasional';
import { jarakM, MAKS_UBIN_RUTE, tahapUbinRute } from '../lib/nasional/koridor';
import { ruasSepanjang } from '../lib/route/namaJalan';
import { siapkanUbin, type KotakMerc, type UbinSiap } from '../lib/nasional/gambarAsap';
import { cariRuteNasional, type ModaNasional } from '../lib/nasional/cariNasional';
import { blokSembilan, jalanNasionalUrl } from '../lib/nasional/ambilJalan';
import { walkExhaust } from '../lib/route/walkExhaust';
import type { WalkRoute } from '../lib/route/client';

export interface AsapReq { id: number; base: string; tiles: Array<[number, number, number]>; hourLocal: number; hourKey: string;
  /** M-D231: the pilot boxes (normalised Mercator); roads whose centre lies in one are left to the pilot field */
  lewati?: KotakMerc[] }
/** M-D231: a tile as the map draws it, projected in this worker (siapkanUbin), so the page does no per-point work. */
export type AsapPeta = Pick<UbinSiap, 'nx' | 'ny' | 'kotak' | 'offs' | 'nox' | 'k'> & { key: string; ms: number; cache: boolean };
export interface AsapTile { key: string; coords: Float32Array; offs: Uint32Array; nox: Float32Array; k: Uint8Array; o: Int8Array; ms: number; cache: boolean;
  /** M-D35: OSM name of each road line ('' none), for the turn-by-turn directions of routes; not sent to the page */
  n?: string[] }
export interface RuteReq {
  type: 'rute'; id: number; base: string; hourLocal: number; hourKey: string;
  from: { lat: number; lng: number }; to: { lat: number; lng: number };
  /** walk (default) or motor (M-F02, 30 Nov) */
  moda?: ModaNasional;
}
/** A tapped point snaps to a road within this distance, then within the wider one (a park, a campus, an airport). */
const TEMPEL_M = [300, 1000] as const;

let pm: PMTiles | null = null;
/**
 * M-D19: road tile bytes from the page (one archive and one download per tile for every worker), when the page gave a
 * port ({ type: 'jalan', port }); otherwise this worker reads the archive itself (the route worker).
 */
let ambil: ((z: number, x: number, y: number) => Promise<ArrayBuffer | null>) | null = null;
function pakaiPort(port: MessagePort) {
  let n = 0;
  const tunggu = new Map<number, (b: ArrayBuffer | null) => void>();
  port.onmessage = (e: MessageEvent<{ i: number; buf: ArrayBuffer | null }>) => { tunggu.get(e.data.i)?.(e.data.buf); tunggu.delete(e.data.i); };
  ambil = (z, x, y) => new Promise((ok) => { const i = ++n; tunggu.set(i, ok); port.postMessage({ i, z, x, y }); });
}
let windP: Promise<WindFile | null> | null = null;
const tiles = new Map<string, Promise<MvtLine[]>>();
type Saved = Omit<AsapTile, 'cache' | 'ms'>;
interface AsapDB extends DBSchema { ubin: { key: string; value: Saved } }
let db: Promise<IDBPDatabase<AsapDB>> | null = null;
// the tile key (z/x/y@hour) is the record's own key path
const store = () => (db ??= openDB<AsapDB>('breeva-asap-nasional', 1, { upgrade: (d) => { d.createObjectStore('ubin', { keyPath: 'key' }); } }));

function tile(z: number, x: number, y: number): Promise<MvtLine[]> {
  const key = `${z}/${x}/${y}`;
  let p = tiles.get(key);
  if (!p) {
    const bytes = ambil ? ambil(z, x, y) : pm!.getZxy(z, x, y).then((r) => (r ? r.data : null));
    p = bytes.then((b) => (b ? decodeLines(new Uint8Array(b), 'jalan', z, x, y) : [])).catch(() => []);
    tiles.set(key, p);
  }
  return p;
}

function windHour(w: WindFile | null): number {
  if (!w?.hours.length) return 0;
  let best = 0;
  w.hours.forEach((h, i) => { if (Math.abs(Date.parse(h) - Date.now()) < Math.abs(Date.parse(w.hours[best]) - Date.now())) best = i; });
  return best;
}

function siapkan(base: string) {
  pm ??= new PMTiles(jalanNasionalUrl(base));
  windP ??= fetch(`${base}/v/nasional/angin.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
}

/** Exhaust of the roads of one z14 tile at this hour: from IndexedDB when computed before, else computed and kept. */
async function hitungUbin(z: number, x: number, y: number, hourLocal: number, hourKey: string): Promise<AsapTile> {
  const t0 = performance.now();
  const key = `${z}/${x}/${y}@${hourKey}`;
  try {
    const hit = await (await store()).get('ubin', key);
    // M-D20: records kept before the one-way flag was added are computed again
    // M-D35: and records kept before the street names were added
    if (hit && (hit as Partial<Saved>).o && Array.isArray((hit as Partial<Saved>).n)) return { ...(hit as Saved), ms: performance.now() - t0, cache: true };
  } catch { /* private mode: compute */ }
  const wind = await windP;
  const [centre, ...around] = await Promise.all(blokSembilan(z, x, y).map(([zz, xx, yy]) => tile(zz, xx, yy)));
  const r = asapUbin(centre, around.flat(), hourLocal, wind, windHour(wind));
  const n = r.reduce((a, s) => a + s.coords.length, 0);
  const coords = new Float32Array(n * 2), offs = new Uint32Array(r.length + 1), nox = new Float32Array(r.length), k = new Uint8Array(r.length), ow = new Int8Array(r.length);
  let o = 0;
  r.forEach((s, i) => { offs[i] = o; for (const [lon, lat] of s.coords) { coords[2 * o] = lon; coords[2 * o + 1] = lat; o++; } nox[i] = s.nox; k[i] = s.k; ow[i] = s.o; });
  const nm = r.map((s) => s.n);
  offs[r.length] = o;
  const out: AsapTile = { key, coords, offs, nox, k, o: ow, n: nm, ms: performance.now() - t0, cache: false };
  try { await (await store()).put('ubin', { key, coords, offs, nox, k, o: ow, n: nm }); } catch { /* not kept */ }
  return out;
}

async function rute(q: RuteReq) {
  const t0 = performance.now();
  siapkan(q.base);
  const moda: ModaNasional = q.moda ?? 'walk';
  const tahap = tahapUbinRute(q.from, q.to);
  if (tahap[0].length > MAKS_UBIN_RUTE) throw new Error('titik berangkat dan tujuan terlalu jauh untuk dihitung di ponsel');
  // M-F123: the corridor first; when its roads join no path between the ends (rural roads along ridges, a river), a wider
  // box, then the widest that fits; tiles computed before come from memory, so each step only adds the new ones
  let daftar = tahap[0];
  let g: ReturnType<typeof bangunGraf> | null = null, s = -1, t = -1;
  let cari: ReturnType<typeof cariRuteNasional> | null = null;
  const selesai = new Map<string, AsapTile>();
  for (const [k, langkah] of tahap.entries()) {
    daftar = langkah;
    for (const [z, x, y] of daftar) {
      const kunci = `${z}/${x}/${y}`;
      if (!selesai.has(kunci)) selesai.set(kunci, await hitungUbin(z, x, y, q.hourLocal, q.hourKey));
      (self as unknown as Worker).postMessage({ id: q.id, type: 'progres', selesai: daftar.filter(([zz, xx, yy]) => selesai.has(`${zz}/${xx}/${yy}`)).length, total: daftar.length });
    }
    g = bangunGraf(daftar.map(([z, x, y]) => selesai.get(`${z}/${x}/${y}`)!));
    const gg = g;
    const tempel = (la: number, lo: number) => { for (const m of TEMPEL_M) { const u = simpulTerdekat(gg, la, lo, m); if (u >= 0) return u; } return -1; };
    s = tempel(q.from.lat, q.from.lng); t = tempel(q.to.lat, q.to.lng);
    if (s < 0 || t < 0) { if (k === tahap.length - 1) throw new Error(`titik ${s < 0 ? 'berangkat' : 'tujuan'} lebih dari 1 km dari jalan di peta; ketuk lebih dekat ke jalan`); continue; }
    cari = cariRuteNasional(g, s, t, moda);
    if (cari.routes.length) break;
  }
  if (!g || !cari?.routes.length) {
    const km = Math.round(jarakM(q.from, q.to) / 1000);
    throw new Error(`tidak ada jalan di peta yang menyambungkan kedua titik dalam beberapa km di sekitarnya (garis lurus ${km} km; misalnya dipisah lembah, sungai, atau laut). Coba ketuk titik di jalan lain`);
  }
  const xOf = walkExhaust(g.nox);
  const hasil = cari;
  const graf = g;
  const routes: WalkRoute[] = hasil.routes.map((r) => {
    let dosis = 0, waktu = 0;
    for (const e of r.edges) { const tS = graf.lenDm[e] / 10 / hasil.kecepatan(e); waktu += tS; dosis += xOf(e) * tS; }
    const exh = waktu > 0 ? dosis / waktu : 0;
    return { lengthM: Math.round(r.lengthM), timeS: Math.round(r.timeS), pm25Mean: Number.NaN, no2Mean: exh, exhMean: exh,
      coords: r.nodes.map((u) => [graf.lon[u], graf.lat[u]] as [number, number]), w: r.w, forecastHour: null,
      // M-D35: where the street name changes along the route ([first point of the stretch, name]), for the directions
      jalan: ruasSepanjang(r.edges, r.nodes, { off: graf.off, target: graf.target, titik: () => 2 }, graf.namaE, graf.nama, null) };
  });
  return { routes, ms: performance.now() - t0, ubin: daftar.length };
}

self.onmessage = async (ev: MessageEvent<AsapReq | RuteReq | { type: 'jalan'; port: MessagePort }>) => {
  if ((ev.data as { type?: string }).type === 'jalan') { pakaiPort((ev.data as { port: MessagePort }).port); return; }
  if ((ev.data as RuteReq).type === 'rute') {
    const q = ev.data as RuteReq;
    try { (self as unknown as Worker).postMessage({ id: q.id, type: 'rute', ...(await rute(q)) }); }
    catch (e) { (self as unknown as Worker).postMessage({ id: q.id, type: 'rute', galat: (e as Error).message }); }
    return;
  }
  const { id, base, hourLocal, hourKey, lewati = [] } = ev.data as AsapReq;
  siapkan(base);
  // M-D19: every road tile of the batch is asked for at once (each tile, then its neighbours), so on a slow link the
  // requests overlap instead of starting tile by tile after the previous one was computed
  for (const [z, x, y] of (ev.data as AsapReq).tiles) for (const [zz, xx, yy] of blokSembilan(z, x, y)) void tile(zz, xx, yy);
  for (const [z, x, y] of (ev.data as AsapReq).tiles) {
    const out = await hitungUbin(z, x, y, hourLocal, hourKey);
    // M-D231: projected here and without the roads inside a pilot box; the map does not need the names or one-way flags
    const u = siapkanUbin(out, lewati);
    const peta: AsapPeta = { key: out.key, ms: out.ms, cache: out.cache, nx: u.nx, ny: u.ny, kotak: u.kotak, offs: u.offs, nox: u.nox, k: u.k };
    (self as unknown as Worker).postMessage({ id, tile: peta }, [u.nx.buffer, u.ny.buffer, u.kotak.buffer, u.offs.buffer, u.nox.buffer, u.k.buffer]);
  }
  (self as unknown as Worker).postMessage({ id, done: true });
};
