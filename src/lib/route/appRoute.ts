/**
 * The in-app map (/home) on the on-device engine of /peta (task F1-18): which destinations route on the device, where
 * the route starts, and the chosen on-device route as the app's Route for walk tracking. Pure; tested in
 * tests/app-route.test.ts.
 */
import { FIELD_REGIONS, type FieldRegion } from '../field/source';
import type { WalkRoute } from './client';
import type { Route, TransportMode } from '../../types';
import { garisPerjalanan, meterAntara } from './perjalanan';
import { petunjukBelok } from './petunjuk';

export interface P { lat: number; lng: number }

/** The field region containing the point (bounds as in FIELD_REGIONS), or null. */
export function fieldRegionOf(p: P | null | undefined): FieldRegion | null {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return null;
  return FIELD_REGIONS.find((r) => r.bounds[0][0] <= p.lat && p.lat <= r.bounds[1][0] && r.bounds[0][1] <= p.lng && p.lng <= r.bounds[1][1]) ?? null;
}

/** The user's position starts the route when it lies in the destination's region; otherwise null (the user taps). */
export function deviceRouteStart(gps: P | null | undefined, dest: P | null | undefined): P | null {
  const r = fieldRegionOf(dest);
  if (!r || !gps || fieldRegionOf(gps) !== r) return null;
  return { lat: gps.lat, lng: gps.lng };
}

/**
 * M-F10 (uji Chrome 30 Nov: at home in Tabanan with a destination in Kuta, Beranda asked for a tap although the phone knew
 * where it was): the position starts the route when it lies in the destination's region, or else when it is close enough
 * for the phone to route there on the national road tiles (batasKm, by mode: ruteNasional.ts BATAS_NASIONAL_KM).
 */
export function routeStartFromGps(gps: P | null | undefined, dest: P | null | undefined, batasKm: number): P | null {
  const sama = deviceRouteStart(gps, dest);
  if (sama) return sama;
  if (!gps || !dest || !Number.isFinite(gps.lat) || !Number.isFinite(gps.lng)) return null;
  return meterAntara(gps, dest) <= batasKm * 1000 ? { lat: gps.lat, lng: gps.lng } : null;
}

/** On-device graphs exist for walking and motorbike only: every other mode of the old selector has no device route. */
export function routeModeFor(t: TransportMode): 'walk' | 'motor' {
  return t === 'motorcycle' ? 'motor' : 'walk';
}

export function transportFor(m: 'walk' | 'motor'): TransportMode {
  return m === 'motor' ? 'motorcycle' : 'walking';
}

/**
 * An on-device route as the app's Route, so the existing walk tracking (progress bar, remaining distance, arrival,
 * walked part of the line) follows its polyline. M-D16: turn-by-turn directions in Indonesian from the line's shape
 * (petunjuk.ts; the device graph has no street names).
 */
export function deviceRouteAsRoute(r: WalkRoute, o: {
  id: string; userId: string; cleanest: boolean; avgAqi: number; points: number; now?: Date;
  /** where the walker stands and the destination pin: the line is joined to both when they are near its ends */
  awal?: { lat: number; lng: number } | null; tujuan?: { lat: number; lng: number } | null; warna?: string;
}): Route {
  const waypoints = garisPerjalanan(r.coords.map(([lon, lat]) => ({ lat, lng: lon })), o.awal, o.tujuan);
  const first = waypoints[0] ?? { lat: 0, lng: 0 };
  const last = waypoints[waypoints.length - 1] ?? first;
  return {
    id: o.id,
    user_id: o.userId,
    start_point: first,
    end_point: last,
    waypoints,
    // the line may start with the walker's own point (garisPerjalanan): the name indices then shift by one
    instructions: petunjukBelok(waypoints, r.timeS, r.jalan?.map(([i, n, b]) => [i + (waypoints.length > r.coords.length && waypoints[0].lng !== r.coords[0]?.[0] ? 1 : 0), n, b] as [number, string, number?])),
    distance_meters: Math.round(r.lengthM),
    duration_seconds: Math.round(r.timeS),
    avg_aqi: o.avgAqi,
    eco_points_earned: o.points,
    route_type: o.cleanest ? 'eco' : 'fast',
    created_at: (o.now ?? new Date()).toISOString(),
    aqi_estimate: 'model',
    ...(o.warna ? { route_color: o.warna } : {}),
  };
}

/**
 * The "Pakai lokasiku" button on /peta (task F3-14): the phone's position becomes the start of the route to the chosen
 * destination when both lie in the same field region, or (M-F135, like Beranda since M-F10) when it is within the
 * on-device limit of the mode (batasKm); the note says what happened when it cannot.
 */
export function locationStart(gps: P | null | undefined, dest: P | null | undefined, error?: string | null, batasKm = 0): { start: P | null; note: string | null } {
  if (error) return { start: null, note: 'Lokasi tidak bisa dipakai (izin ditolak atau tidak tersedia). Ketuk titik berangkat di peta.' };
  if (!gps) return { start: null, note: null };
  if (!dest) return { start: null, note: 'Lokasimu akan dipakai sebagai titik berangkat setelah tujuan dipilih.' };
  const start = routeStartFromGps(gps, dest, batasKm);
  if (start) return { start, note: 'Berangkat dari lokasimu sekarang. Ketuk peta untuk titik berangkat lain.' };
  const km = (meterAntara(gps, dest) / 1000).toLocaleString('id-ID', { maximumFractionDigits: 0 });
  return { start: null, note: `Lokasimu ${km} km dari tujuan (garis lurus), lebih jauh dari batas rute di ponsel (${batasKm} km). Ketuk titik berangkat di peta.` };
}
