/**
 * M-D22: street names for the turn-by-turn directions (scripts/field/nama-jalan.mts writes one file per region from the
 * road pack: the OpenStreetMap name of every pack road; names (c) OpenStreetMap contributors, ODbL).
 */
export interface NamaJalanFile {
  format: 'nama_jalan'; region: string; nama: string[]; sel: Record<string, number[]>;
  /** M-D23: pack roads tagged junction=roundabout|circular in OpenStreetMap, as road indices i per cell c */
  bundar?: Record<string, number[]>;
}

/**
 * A stretch of a route: [index of its first coordinate, street name ('' = none), exit number]. The third element is only
 * present for a stretch on a roundabout (M-D23): the exit taken, counted from the entry (0 = the route ends on it).
 */
export type RuasJalan = [number, string, number?];

/**
 * M-D23: _nama2.json carries the roundabouts as well. A new name, because the phone keeps this file cache-first (and in
 * the saved offline region): the old _nama.json stays for app versions before it.
 */
export function urlNamaJalan(base: string, region: { name: string; geometry: string }): string {
  return `${base}/graphs/${region.geometry}/${region.name}_nama2.json`;
}

/**
 * The street at coordinate index i of a route, from its name changes ([first index of a stretch, name], in order); '' when
 * the stretch has no name or the route carries no names.
 */
export function jalanPada(jalan: ReadonlyArray<readonly [number, string, number?]> | undefined, i: number): string {
  if (!jalan?.length) return '';
  let nama = '';
  for (const [k, n] of jalan) { if (k > i) break; nama = n; }
  return nama;
}

/** What the route needs of the graph to split it into stretches (WalkGraph has all of it). */
export interface GrafRuas { off: ArrayLike<number>; target: ArrayLike<number>; titik(e: number, u: number): number }

/**
 * M-D22/M-D23: the stretches of a route where the street name changes or a roundabout starts or ends. Edges follow the
 * route (edge k leaves node nodes[k]); titik(e, u) is the number of points of edge e drawn from u, and consecutive edges
 * share their joining point. On a roundabout the exits passed are the edges at each node inside it that are not part of
 * the roundabout and that the traveller may take (boleh); the exit taken is one more than those passed.
 */
export function ruasSepanjang(edges: number[], nodes: number[], g: GrafRuas, nama: ArrayLike<number> | null, daftar: string[],
  bundar: ArrayLike<number> | null, boleh: (e: number) => boolean = () => true): RuasJalan[] {
  const out: RuasJalan[] = [];
  let idx = 0, akhir = -1, dalam = false, lewat = 0;
  edges.forEach((e, k) => {
    const n = nama ? nama[e] ?? 0 : 0;
    const b = !!bundar && bundar[e] === 1;
    if (b) {
      if (!dalam) { out.push([idx, daftar[n] ?? '', 0]); dalam = true; lewat = 0; }
      else {
        const u = nodes[k];
        for (let x = g.off[u]; x < g.off[u + 1]; x++) if (bundar![x] !== 1 && boleh(x)) lewat++;
      }
      akhir = -1;
    } else {
      if (dalam) { out[out.length - 1][2] = lewat + 1; dalam = false; akhir = -1; }
      if (n !== akhir) { out.push([idx, daftar[n] ?? '']); akhir = n; }
    }
    idx += g.titik(e, nodes[k]) - 1;
  });
  return out;
}
