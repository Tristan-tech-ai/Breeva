/**
 * M-D22: street names for the phone's turn-by-turn directions. The route graph knows the road of each edge (pack cell c,
 * road i) but not its name; this writes one small file per region with the OpenStreetMap name of every pack road:
 *   { format: 'nama_jalan', region, nama: ['', 'Jalan Pajajaran', ...], sel: { '<c>': [name index per road i] } }
 * Index 0 = no name (most residential lanes). Names (c) OpenStreetMap contributors, ODbL.
 * M-D23: with --bundaran (default <root>/graphs/2026-11/<name>_bundaran_osm.json when it exists; OSM ways tagged
 * junction=roundabout|circular, from .claude/loop/m_d23_bundaran.mts) the file also lists those roads: bundar { '<c>': [i] }.
 *
 *   pnpm exec tsx scripts/field/nama-jalan.mts --name kota_bogor [--root D:/breeva-ml-data/field] [--out <file>]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RoadPack } from './pack.js';

const arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const name = arg('name', 'kota_bogor');
const root = arg('root', 'D:/breeva-ml-data/field');
const out = arg('out', join(root, 'graphs', '2026-11', `${name}_nama.json`));
const bundaranFile = arg('bundaran', join(root, 'graphs', '2026-11', `${name}_bundaran_osm.json`));

export interface NamaJalanFile { format: 'nama_jalan'; region: string; nama: string[]; sel: Record<string, number[]>; bundar?: Record<string, number[]> }

export function namaJalan(pack: Pick<RoadPack, 'n' | 'col' | 'str'>, region: string, bundaranWay?: ReadonlySet<number>): NamaJalanFile {
  const c = pack.col<Uint16Array>('c'), ii = pack.col<Uint32Array>('i');
  const nama: string[] = [''];
  const idx = new Map<string, number>();
  const sel: Record<string, number[]> = {};
  for (let k = 0; k < pack.n; k++) {
    const s = (pack.str('name', k) ?? '').trim();
    let j = 0;
    if (s) { j = idx.get(s) ?? 0; if (!j) { j = nama.length; nama.push(s); idx.set(s, j); } }
    const arr = (sel[String(c[k])] ??= []);
    while (arr.length <= ii[k]) arr.push(0);
    arr[ii[k]] = j;
  }
  if (!bundaranWay?.size) return { format: 'nama_jalan', region, nama, sel };
  const way = pack.col<Float64Array>('osm_way_id');
  const bundar: Record<string, number[]> = {};
  for (let k = 0; k < pack.n; k++) if (bundaranWay.has(way[k])) (bundar[String(c[k])] ??= []).push(ii[k]);
  return { format: 'nama_jalan', region, nama, sel, bundar };
}

if (process.argv[1]?.endsWith('nama-jalan.mts')) {
  const pack = new RoadPack(new Uint8Array(readFileSync(join(root, 'packs', '2026-11', `${name}.bin`))));
  const ways = existsSync(bundaranFile) ? new Set<number>((JSON.parse(readFileSync(bundaranFile, 'utf8')) as { ways: Array<{ id: number }> }).ways.map((w) => w.id)) : undefined;
  const f = namaJalan(pack, name, ways);
  writeFileSync(out, JSON.stringify(f));
  const named = Object.values(f.sel).reduce((a, arr) => a + arr.filter((x) => x > 0).length, 0);
  const bundar = Object.values(f.bundar ?? {}).reduce((a, arr) => a + arr.length, 0);
  console.log(JSON.stringify({ region: name, ruas: pack.n, bernama: named, nama_unik: f.nama.length - 1, ruas_bundaran: bundar, bytes: JSON.stringify(f).length, out }));
}
