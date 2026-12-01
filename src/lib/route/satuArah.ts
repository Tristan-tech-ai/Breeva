/**
 * M-F120: the directed edges of a region's route graph closed to motor vehicles because they run against a one-way road
 * (scripts/field/satu-arah-masker.mts builds the file from OpenStreetMap). File 'BSA1': uint32 m (edges of the graph it
 * belongs to), uint32 count, then count uint32 edge indices, little endian. A file for another graph is refused, so an
 * old graph never gets a wrong mask; no file means no mask (motor routes as before).
 */
/**
 * Version of the mask files on the CDN. The route worker keeps them cache-first, so a rebuilt mask gets a new version (the
 * query string is a new cache key). v2 (1 Des 2026): samples beyond a one-way's own end no longer count against it.
 * v3 (M-F143, 2 Des 2026): roads OpenStreetMap closes to motorcycles (access/vehicle/motor_vehicle/motorcycle=no,
 * construction) are closed too, both ways. v3 lives under its own file name (…_satu_arah_v3.bin), so the v2 file the site
 * before it reads stays as it was and a rollback keeps its mask.
 */
export const SATU_ARAH_VERSI = 3;

/** The mask file of a region from its edge-shapes file URL (…_bentuk2.bin), with the version. */
export function urlSatuArah(bentukUrl: string): string {
  return `${bentukUrl.replace(/_bentuk2\.bin$/, `_satu_arah_v${SATU_ARAH_VERSI}.bin`)}?v=${SATU_ARAH_VERSI}`;
}

export function tulisSatuArah(m: number, tutup: readonly number[]): Uint8Array {
  const b = new Uint8Array(12 + 4 * tutup.length);
  b.set([0x42, 0x53, 0x41, 0x31]); // 'BSA1'
  const dv = new DataView(b.buffer);
  dv.setUint32(4, m, true);
  dv.setUint32(8, tutup.length, true);
  tutup.forEach((e, i) => dv.setUint32(12 + 4 * i, e, true));
  return b;
}

/** One byte per edge of the graph, 1 = closed to motors; null when the file does not belong to a graph of m edges. */
export function bacaSatuArah(bytes: Uint8Array, m: number): Uint8Array | null {
  if (bytes.length < 12 || bytes[0] !== 0x42 || bytes[1] !== 0x53 || bytes[2] !== 0x41 || bytes[3] !== 0x31) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(4, true) !== m) return null;
  const n = dv.getUint32(8, true);
  if (bytes.length < 12 + 4 * n) return null;
  const mask = new Uint8Array(m);
  for (let i = 0; i < n; i++) {
    const e = dv.getUint32(12 + 4 * i, true);
    if (e < m) mask[e] = 1;
  }
  return mask;
}
