/**
 * M-F103: the colour of a road outside the pilot regions for each display mode, the same scales as the pilot field
 * (lib/field/color.ts). Null = not drawn (the background of that tile has not arrived, or the mode is not offered here).
 *   Asap kendaraan  NO2: the exhaust NOx; PM2,5: its primary PM2.5 (the pilot's emission ratio)
 *   Udara total     the kab/kota background PM2.5 of this hour plus that primary PM2.5, as ISPU or on the PM2.5 scale;
 *                   NO2 (M-D13): the kab/kota CAMS NO2 background plus the exhaust NOx, on the NO2 total scale
 * Harga hirup is not offered outside the pilot: the on-phone index from the national basemap's buildings failed its
 * test on 1 Des (DECISIONS); the harga mode draws nothing here.
 */
import type { PollutantType, RoadDisplayMode } from '../../types';
import { EMISSION_G_PER_KM } from '../field/exhaust';
import { pm25Category } from '../ispu';
import { lerpColor, TOTAL_STOPS, trafficColor } from '../roadColors';

/** Primary PM2.5 per unit of NOx from the same traffic (0.08 / 1.2 g/km, exhaust.ts). */
export const PM25_PER_NOX = EMISSION_G_PER_KM.pm25 / EMISSION_G_PER_KM.nox;

export function warnaNasional(pollutant: PollutantType, mode: RoadDisplayMode, nox: number, latar?: number | null, latarNo2?: number | null): string | null {
  if (mode === 'harga') return null;
  const pm = nox * PM25_PER_NOX;
  if (mode === 'total') {
    if (pollutant === 'no2') return latarNo2 == null || !Number.isFinite(latarNo2) ? null : lerpColor(TOTAL_STOPS.no2, latarNo2 + nox);
    if (latar == null || !Number.isFinite(latar)) return null;
    return pollutant === 'pm25' ? lerpColor(TOTAL_STOPS.pm25, latar + pm) : pm25Category(latar + pm).color;
  }
  return pollutant === 'pm25' ? trafficColor('pm25', pm) : trafficColor('no2', nox);
}
