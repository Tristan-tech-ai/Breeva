/**
 * M-F114 (Tristan, 1 Des 2026): coming back to Beranda from another page put the map back at its starting point (the
 * GPS or the region's home), not where he had been looking. The last view (centre and zoom) is kept for the session and
 * used when Beranda opens again within two hours.
 */
const KUNCI = 'breeva-pandang-beranda';
const MAKS_MS = 2 * 60 * 60 * 1000;

export interface Pandang { lat: number; lng: number; zoom: number }
type Simpanan = Pick<Storage, 'getItem' | 'setItem'>;
const sesi = (): Simpanan | null => { try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { return null; } };

export function simpanPandang(v: Pandang, s: Simpanan | null = sesi(), now = Date.now()): void {
  if (!s || !Number.isFinite(v.lat) || !Number.isFinite(v.lng) || !Number.isFinite(v.zoom)) return;
  try { s.setItem(KUNCI, JSON.stringify({ lat: v.lat, lng: v.lng, zoom: v.zoom, t: now })); } catch { /* private mode */ }
}

export function bacaPandang(s: Simpanan | null = sesi(), now = Date.now()): Pandang | null {
  if (!s) return null;
  try {
    const v = JSON.parse(s.getItem(KUNCI) || 'null') as (Pandang & { t: number }) | null;
    if (!v || ![v.lat, v.lng, v.zoom, v.t].every(Number.isFinite) || now - v.t > MAKS_MS || now < v.t) return null;
    return { lat: v.lat, lng: v.lng, zoom: v.zoom };
  } catch { return null; }
}
