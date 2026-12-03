/**
 * M-D195 (Tristan 3 Dec, as Google Maps "Choose start location"): the start of a route on the app map. Lokasiku (the phone's
 * position, as before), a place found by name in the region packs (also without internet), or a tap on the map. A laptop
 * without GPS (the final runs on a committee laptop) picks a place or taps the map. Pure: the page holds the state.
 */
import type { POI } from '../poi-api';
import { searchPoiPack } from '../poiPack';

export type AsalMode = 'gps' | 'tempat' | 'peta';
export interface Titik { lat: number; lng: number; name: string }
type LatLng = { lat: number; lng: number };

/** The start given to the route engine: the position, the chosen place, or none (the next map tap is the start). */
export function asalRute(mode: AsalMode, pilih: Titik | null, gps: LatLng | null): LatLng | null {
  if (mode === 'tempat') return pilih ? { lat: pilih.lat, lng: pilih.lng } : null;
  if (mode === 'peta') return null;
  return gps;
}

/** What the "Dari" field says. */
export function labelAsal(mode: AsalMode, pilih: Titik | null, adaGps: boolean): string {
  if (mode === 'tempat' && pilih) return pilih.name;
  if (mode === 'peta') return 'Ketuk titik di peta';
  return adaGps ? 'Lokasiku' : 'Lokasiku (izin lokasi belum ada)';
}

/** The swap button: start and destination change places when both are known. */
export function tukarAsalTujuan(asal: Titik | null, tujuan: Titik | null): { asal: Titik; tujuan: Titik } | null {
  return asal && tujuan ? { asal: tujuan, tujuan: asal } : null;
}

/**
 * Places for the start field, by name, from the region packs in the order given (the region at the map first): the same
 * ranking as the main search box (searchPoiPack), at most six, no duplicates. A region without a pack is skipped.
 */
export async function cariAsal(query: string, near: LatLng, wilayah: readonly string[], muat: (w: string) => Promise<POI[]>): Promise<Titik[]> {
  if (query.trim().length < 2) return [];
  const out: Titik[] = [];
  const ada = new Set<string>();
  for (const w of wilayah) {
    let pois: POI[];
    try { pois = await muat(w); } catch { continue; }
    for (const p of searchPoiPack(pois, query, near, 6)) {
      const k = `${p.name}@${p.coordinate.lat},${p.coordinate.lng}`;
      if (ada.has(k)) continue;
      ada.add(k);
      out.push({ lat: p.coordinate.lat, lng: p.coordinate.lng, name: p.name });
      if (out.length >= 6) return out;
    }
  }
  return out;
}
