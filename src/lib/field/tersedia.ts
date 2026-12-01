/**
 * M-U03: what /peta can honestly draw. The static field has PM2.5 and NO2 (total and exhaust part) and the harga hirup;
 * it has no O3 and no PM10, which earlier fell back to PM2.5 without saying so. Outside the pilot regions only the
 * exhaust computed on the phone exists (NOx from the road class, indicative, from zoom 13); since M-F103 also Udara total
 * (the kab/kota background PM2.5 plus the exhaust's PM2.5), drawn by NationalExhaustLayer.
 */
import type { PollutantType, RoadDisplayMode } from '../../types';

export interface Tersedia {
  polutan: ReadonlySet<PollutantType>; mode: ReadonlySet<RoadDisplayMode>; alasan: string;
  /** pollutants that cannot be drawn in 'Udara total' here (outside the pilot: NO2, no national NO2 background) */
  tanpaTotal?: ReadonlySet<PollutantType>;
}

/** Whether pollutant p can be drawn with display mode m here (the panel greys it, the page falls back to ISPU). */
export function bisaPolutan(t: Tersedia, p: PollutantType, m: RoadDisplayMode): boolean {
  return t.polutan.has(p) && !(m === 'total' && !!t.tanpaTotal?.has(p));
}

const SEMUA_P: PollutantType[] = ['aqi', 'pm25', 'no2', 'o3', 'pm10'];
const SEMUA_M: RoadDisplayMode[] = ['traffic', 'total', 'harga'];
const cache = new Map<string, Tersedia>();

export function tersediaDiPeta(fieldStatic: boolean, luarPilot: boolean): Tersedia {
  const key = `${fieldStatic}|${luarPilot}`;
  const hit = cache.get(key);
  if (hit) return hit; // the same object for the same inputs (React effect dependencies)
  let t: Tersedia;
  if (!fieldStatic) t = { polutan: new Set(SEMUA_P), mode: new Set(SEMUA_M), alasan: '' };
  else if (luarPilot) {
    // M-F103 (Tristan, 1 Des): exhaust and Udara total computed on the phone, indicative; harga hirup failed its test
    t = {
      polutan: new Set<PollutantType>(['aqi', 'pm25', 'no2']),
      mode: new Set<RoadDisplayMode>(['traffic', 'total']),
      alasan: 'Di luar Badung–Denpasar dan Kota Bogor semua dihitung di HP mulai zoom 13 dan indikatif: udara total = udara latar kabupaten/kota ditambah asap kendaraan. NO₂ total = NO₂ latar CAMS per kabupaten/kota ditambah asap kendaraan; belum bisa divalidasi, tidak ada sensor NO₂ terbuka. Harga hirup belum: hitungan dari bangunan peta dasar nasional sudah diuji (1 Des) dan belum cukup cocok dengan wilayah pilot. O₃ dan PM₁₀ belum dihitung per jalan di wilayah mana pun.',
    };
  } else {
    t = {
      polutan: new Set<PollutantType>(['aqi', 'pm25', 'no2']),
      mode: new Set(SEMUA_M),
      alasan: 'O₃ dan PM₁₀ belum dihitung per ruas jalan.',
    };
  }
  cache.set(key, t);
  return t;
}
