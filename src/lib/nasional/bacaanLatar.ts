/**
 * M-D06: outside Badung–Denpasar and Kota Bogor the value card read the old API (Bandung ISPU 202) while /pantau and
 * /udara/<kota> showed the national kab/kota background for the same place. The card now reads that background too
 * (latar.json: CAMS corrected by the nearest citizen sensors, measured or indicative per kab/kota); the old API answers
 * only when the background has no value there.
 */
import type { AirQualityData, AQILevel, Coordinate } from '../../types';
import { pm25ToAqi } from '../roadColors';
import { kabKotaDiTitik, latarSini, muatIndeksKabKota, TINGKAT_NILAI, type KabKota } from './kabkota';
import type { LatarFile } from './latar';
import { kmBetween } from './pantau';

/** Source code for readings taken from the national kab/kota background. */
export const LATAR_LAYER_SOURCE = 6;

/** A point outside every kab/kota box counts only when a centre is this close (the sea off a coastal town). */
const BATAS_LUAR_KM = 60;

// Provinces on Central (UTC+8) and Eastern (UTC+9) Indonesian time; the rest are on Western time (UTC+7).
const WITA = new Set(['ID-BA', 'ID-NB', 'ID-NT', 'ID-KS', 'ID-KI', 'ID-KU', 'ID-SA', 'ID-ST', 'ID-SN', 'ID-SG', 'ID-SR', 'ID-GO']);
const WIT = new Set(['ID-MA', 'ID-MU', 'ID-PA', 'ID-PB', 'ID-PD', 'ID-PE', 'ID-PS', 'ID-PT']);

/** Hours from UTC to local time in the province (ISO 3166-2:ID code). */
export function offsetProvinsi(iso: string): number {
  return WIT.has(iso) ? 9 : WITA.has(iso) ? 8 : 7;
}

function levelOf(aqi: number): AQILevel {
  return aqi <= 50 ? 'good' : aqi <= 100 ? 'moderate' : aqi <= 150 ? 'unhealthy-sensitive' : aqi <= 200 ? 'unhealthy' : aqi <= 300 ? 'very-unhealthy' : 'hazardous';
}

/** The kab/kota holding the point, or the nearest one within BATAS_LUAR_KM; null outside Indonesia. */
export function kabKotaUntukBacaan(all: KabKota[], c: Coordinate): KabKota | null {
  const k = kabKotaDiTitik(all, c.lat, c.lng);
  if (!k) return null;
  const [w, s, e, n] = k.bbox;
  const dalam = c.lng >= w && c.lat >= s && c.lng <= e && c.lat <= n;
  return dalam || kmBetween(c.lat, c.lng, k.lat, k.lon) <= BATAS_LUAR_KM ? k : null;
}

/** Reading of the kab/kota background at a point for the hour closest to `now`, or null (no kab/kota, no value). */
export function bacaanLatar(all: KabKota[], l: LatarFile | null, c: Coordinate, now = Date.now()): AirQualityData | null {
  const k = kabKotaUntukBacaan(all, c);
  const s = k ? latarSini(l, k.slug, now) : null;
  if (!k || !s || s.v == null || !Number.isFinite(s.v)) return null;
  const aqi = pm25ToAqi(s.v);
  return {
    aqi, level: levelOf(aqi), pm25: s.v, no2: Number.NaN, pm10: Number.NaN, o3: Number.NaN, co: Number.NaN, so2: null,
    timestamp: new Date(Date.parse(s.jam[s.i])).toISOString(), location: c, layer_source: LATAR_LAYER_SOURCE,
    utc_offset_h: offsetProvinsi(k.iso), wilayah_nama: k.nama, tingkat_latar: TINGKAT_NILAI[s.t] as 'terukur' | 'indikatif',
  };
}

let latarJanji: { t: number; p: Promise<LatarFile | null> } | null = null;
/** latar.json from the CDN, kept ten minutes (the builder publishes it hourly). */
function muatLatar(base: string, fetchImpl: typeof fetch): Promise<LatarFile | null> {
  if (latarJanji && Date.now() - latarJanji.t < 600_000) return latarJanji.p;
  const p = fetchImpl(`${base}/v/nasional/latar.json`).then((r) => (r.ok ? (r.json() as Promise<LatarFile>) : null)).catch(() => null);
  latarJanji = { t: Date.now(), p };
  void p.then((v) => { if (!v) latarJanji = null; });
  return p;
}

/** The background reading at a point from the CDN files, or null when either file is missing or has no value there. */
export async function readLatarArea(c: Coordinate, base: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<AirQualityData | null> {
  try {
    const [all, l] = await Promise.all([muatIndeksKabKota(base), muatLatar(base, fetchImpl)]);
    return bacaanLatar(all, l, c);
  } catch {
    return null;
  }
}

/** Test hook: forget the cached background. */
export function lupakanLatar(): void {
  latarJanji = null;
}
