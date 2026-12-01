/**
 * M-F117 (Tristan, 1 Des 2026: "setingan isi peta balik seperti semula, padahal harusnya kesimpan"): the Beranda layer
 * choices (road colours, stations, places, green spaces, fire points, sensor gaps, pollutant, road view, map style) were
 * React state of the page, so every return to Beranda reset them. They are kept on this phone (localStorage) and read
 * back field by field; an unknown or broken value falls back to the default of that field only.
 */
import type { PollutantType, RoadDisplayMode } from '../types';

export type GayaPeta = 'voyager' | 'osm' | 'satellite';
export interface SetelanPeta {
  overlay: boolean; stasiun: boolean; tempat: boolean; hijau: boolean; api: boolean; sensor: boolean;
  /** M-F138: wind arrows (replaces the green-space highlight in the layer panel) */
  angin: boolean;
  polutan: PollutantType; mode: RoadDisplayMode; gaya: GayaPeta;
}
export const SETELAN_AWAL: SetelanPeta = {
  overlay: true, stasiun: false, tempat: true, hijau: false, api: false, sensor: false, angin: false, polutan: 'aqi', mode: 'traffic', gaya: 'voyager',
};
const KUNCI = 'breeva-setelan-peta';
const POLUTAN: readonly PollutantType[] = ['aqi', 'pm25', 'no2', 'o3', 'pm10'];
const MODE: readonly RoadDisplayMode[] = ['traffic', 'total', 'harga'];
const GAYA: readonly GayaPeta[] = ['voyager', 'osm', 'satellite'];

type Simpanan = Pick<Storage, 'getItem' | 'setItem'>;
const lokal = (): Simpanan | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

export function bacaSetelan(s: Simpanan | null = lokal()): SetelanPeta {
  let v: Record<string, unknown> = {};
  try { v = JSON.parse(s?.getItem(KUNCI) || '{}') ?? {}; } catch { v = {}; }
  const bool = (k: keyof SetelanPeta) => (typeof v[k] === 'boolean' ? (v[k] as boolean) : (SETELAN_AWAL[k] as boolean));
  const pilih = <T extends string>(k: keyof SetelanPeta, boleh: readonly T[]) => (boleh.includes(v[k] as T) ? (v[k] as T) : (SETELAN_AWAL[k] as T));
  return {
    overlay: bool('overlay'), stasiun: bool('stasiun'), tempat: bool('tempat'), hijau: bool('hijau'), api: bool('api'), sensor: bool('sensor'), angin: bool('angin'),
    polutan: pilih('polutan', POLUTAN), mode: pilih('mode', MODE), gaya: pilih('gaya', GAYA),
  };
}

export function simpanSetelan(v: SetelanPeta, s: Simpanan | null = lokal()): void {
  try { s?.setItem(KUNCI, JSON.stringify(v)); } catch { /* private mode: the choices last for this visit only */ }
}

/** Keeps some of the choices (the map page shares the pollutant and road view with Beranda), the rest as they were. */
export function simpanSebagian(v: Partial<SetelanPeta>, s: Simpanan | null = lokal()): void {
  simpanSetelan({ ...bacaSetelan(s), ...v }, s);
}
