/**
 * M-F105 (uji langkah Tristan dari Bali, 1 Des 2026): a search answered by fewer than three places of the region in
 * view also looks in the other pilot regions' place packs. From Badung, "Stasiun Bogor" found nothing: the region's own
 * pack has no Bogor places and the ORS geocoder that used to answer is gone (410 since 30 Nov). Pure: the loader is
 * passed in; a pack that cannot load is skipped.
 */
import type { POI } from './poi-api';
import { searchPoiPack } from './poiPack';

export async function cariDiWilayahLain(
  query: string,
  anchor: { lat: number; lng: number },
  kecuali: string | null,
  wilayah: readonly string[],
  muat: (wilayah: string) => Promise<POI[]>,
): Promise<POI[]> {
  const out: POI[] = [];
  for (const w of wilayah) {
    if (w === kecuali) continue;
    try { out.push(...searchPoiPack(await muat(w), query, anchor)); } catch { /* no pack there: skip */ }
  }
  return out;
}
