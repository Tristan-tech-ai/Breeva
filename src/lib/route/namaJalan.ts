/**
 * M-D22: street names for the turn-by-turn directions (scripts/field/nama-jalan.mts writes one file per region from the
 * road pack: the OpenStreetMap name of every pack road; names (c) OpenStreetMap contributors, ODbL).
 */
export interface NamaJalanFile { format: 'nama_jalan'; region: string; nama: string[]; sel: Record<string, number[]> }

export function urlNamaJalan(base: string, region: { name: string; geometry: string }): string {
  return `${base}/graphs/${region.geometry}/${region.name}_nama.json`;
}

/**
 * The street at coordinate index i of a route, from its name changes ([first index of a stretch, name], in order); '' when
 * the stretch has no name or the route carries no names.
 */
export function jalanPada(jalan: ReadonlyArray<readonly [number, string]> | undefined, i: number): string {
  if (!jalan?.length) return '';
  let nama = '';
  for (const [k, n] of jalan) { if (k > i) break; nama = n; }
  return nama;
}
