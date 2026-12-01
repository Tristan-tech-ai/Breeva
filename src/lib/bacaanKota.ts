/**
 * M-D09: a city page opened from another city's page showed that city's number for a moment (the store still held the
 * previous reading). The card shows only a reading that arrived after this city's page opened and that describes a
 * point near the city (a slow answer for the previous city can land after the new page asked for its own).
 */
import type { AirQualityData, Coordinate } from '../types';
import { kmBetween } from './nasional/pantau';

export interface BacaanKota { slug: string; data: AirQualityData }

/** Farther than this from the city's centre a reading belongs to another page (Badung–Denpasar spans about 30 km). */
export const BATAS_KOTA_KM = 60;

export function bacaanUntukKota(b: BacaanKota | null, slug: string | undefined, pusat: Coordinate, km = BATAS_KOTA_KM): AirQualityData | null {
  if (!b || !slug || b.slug !== slug) return null;
  const loc = b.data.location;
  if (loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng) && kmBetween(loc.lat, loc.lng, pusat.lat, pusat.lng) > km) return null;
  return b.data;
}
