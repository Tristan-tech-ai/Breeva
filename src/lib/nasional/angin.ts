/**
 * N-10: national 10 m wind grid (1.5 degree over Indonesia, 24 hours ahead) from the Open-Meteo forecast API with many
 * locations per request. Free use is non-commercial, under 10,000 calls a day (open-meteo.com/en/terms, read 25 Nov 2026);
 * 384 points every 3 hours = 3,072 calls a day.
 */
import { sample, type OmBox } from './omgrid';
export interface WindGrid { lon0: number; lat0: number; step: number; nx: number; ny: number }
export const GRID: WindGrid = { lon0: 95, lat0: -11, step: 1.5, nx: 32, ny: 12 };
/** N-36: the fine grid the smoke paths follow (the ECMWF IFS 0.25 degree points over Indonesia); never published */
export const FINE_GRID: WindGrid = { lon0: 94.5, lat0: -11.5, step: 0.25, nx: 189, ny: 73 };
export const CHUNK = 100;

export interface WindFile {
  format: 'angin';
  updated_at: string;
  sumber: string;
  grid: WindGrid;
  /** N-36: model run the values come from (UTC ISO), when read from s3://openmeteo */
  run?: string;
  /** ISO hours (UTC) of the columns */
  hours: string[];
  /** per grid point (row-major from the south-west), per hour: speed m/s (1 decimal) */
  speed: number[][];
  /** per grid point, per hour: direction the wind comes FROM, degrees */
  dir: number[][];
}

export function gridPoints(): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let j = 0; j < GRID.ny; j++) for (let i = 0; i < GRID.nx; i++) pts.push([GRID.lon0 + i * GRID.step, GRID.lat0 + j * GRID.step]);
  return pts;
}

export function windUrl(pts: Array<[number, number]>): string {
  return 'https://api.open-meteo.com/v1/forecast?latitude=' + pts.map((p) => p[1]).join(',') + '&longitude=' + pts.map((p) => p[0]).join(',')
    + '&hourly=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&forecast_hours=24&timezone=GMT';
}

interface OmLoc { hourly?: { time?: string[]; wind_speed_10m?: (number | null)[]; wind_direction_10m?: (number | null)[] } }

/** Join the chunked answers (each an array of locations, or one object for a single location) into one file. */
export function windFile(answers: Array<OmLoc | OmLoc[]>, now: Date): WindFile {
  const locs = answers.flatMap((a) => (Array.isArray(a) ? a : [a]));
  const hours = (locs[0]?.hourly?.time ?? []).map((t) => `${t}:00Z`.replace(':00:00Z', ':00Z'));
  return {
    format: 'angin', updated_at: now.toISOString(), sumber: 'Open-Meteo (prakiraan angin 10 m)', grid: GRID, hours,
    speed: locs.map((l) => (l.hourly?.wind_speed_10m ?? []).map((v) => (v == null ? -1 : Math.round(v * 10) / 10))),
    dir: locs.map((l) => (l.hourly?.wind_direction_10m ?? []).map((v) => (v == null ? -1 : Math.round(v)))),
  };
}

/** Wind at a point and hour index by bilinear interpolation of u/v (null outside the grid or without data). */
export function windAt(f: WindFile, lon: number, lat: number, h: number): { speed: number; from: number } | null {
  const x = (lon - f.grid.lon0) / f.grid.step, y = (lat - f.grid.lat0) / f.grid.step;
  if (x < 0 || y < 0 || x > f.grid.nx - 1 || y > f.grid.ny - 1) return null;
  const i = Math.min(f.grid.nx - 2, Math.floor(x)), j = Math.min(f.grid.ny - 2, Math.floor(y));
  const fx = x - i, fy = y - j;
  let u = 0, v = 0, w = 0;
  for (const [di, dj, ww] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]] as const) {
    const k = (j + dj) * f.grid.nx + (i + di);
    const s = f.speed[k]?.[h], d = f.dir[k]?.[h];
    if (s == null || d == null || s < 0 || d < 0) continue;
    const rad = (d * Math.PI) / 180; // meteorological: direction the wind comes from
    u += -s * Math.sin(rad) * ww; v += -s * Math.cos(rad) * ww; w += ww;
  }
  if (w === 0) return null;
  u /= w; v /= w;
  const speed = Math.hypot(u, v);
  const from = (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360;
  return { speed: Math.round(speed * 10) / 10, from: Math.round(from) };
}

/**
 * N-36: a wind file on `grid` from u/v boxes read from s3://openmeteo (m/s, [y][x][t]): hourly, with u and v
 * interpolated linearly in time when the model step is longer (ECMWF IFS 0.25 is 3-hourly); speed rounded to 0.1 m/s
 * and the direction the wind comes FROM, as windFile gives from the API.
 */
export function windFromBoxes(u: OmBox, v: OmBox, grid: WindGrid, now: Date, run?: string): WindFile {
  const t0 = u.times[0], t1 = u.times[u.times.length - 1];
  const hours: number[] = [];
  for (let t = t0; t <= t1; t += 3600) hours.push(t);
  // time index and weight of each hour between two model steps
  const at = hours.map((t) => {
    let k = 0;
    while (k + 1 < u.times.length - 1 && u.times[k + 1] <= t) k++;
    const span = (u.times[k + 1] ?? u.times[k]) - u.times[k];
    return { k, w: span > 0 ? (t - u.times[k]) / span : 0 };
  });
  const speed: number[][] = [], dir: number[][] = [];
  for (let j = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++) {
    const lon = grid.lon0 + i * grid.step, lat = grid.lat0 + j * grid.step;
    const us = u.times.map((_, t) => sample(u, lon, lat, t)), vs = v.times.map((_, t) => sample(v, lon, lat, t));
    const sp: number[] = [], dr: number[] = [];
    for (const { k, w } of at) {
      const uu = us[k] * (1 - w) + (w > 0 ? us[k + 1] * w : 0), vv = vs[k] * (1 - w) + (w > 0 ? vs[k + 1] * w : 0);
      if (!Number.isFinite(uu) || !Number.isFinite(vv)) { sp.push(-1); dr.push(-1); continue; }
      sp.push(Math.round(Math.hypot(uu, vv) * 10) / 10);
      dr.push(Math.round((Math.atan2(-uu, -vv) * 180 / Math.PI + 360) % 360));
    }
    speed.push(sp); dir.push(dr);
  }
  return {
    format: 'angin', updated_at: now.toISOString(), sumber: 'ECMWF IFS 0,25 derajat lewat data terbuka Open-Meteo di AWS (angin 10 m)', grid,
    hours: hours.map((t) => new Date(t * 1000).toISOString().slice(0, 16) + 'Z'), speed, dir, ...(run ? { run } : {}),
  };
}

/** Hour index of the wind file closest to `now` (as /pantau). */
export function jamTerdekat(w: WindFile | null, now = Date.now()): number {
  if (!w?.hours.length) return 0;
  let best = 0;
  w.hours.forEach((h, i) => { if (Math.abs(Date.parse(h) - now) < Math.abs(Date.parse(w.hours[best]) - now)) best = i; });
  return best;
}

const MATA_ANGIN = ['utara', 'timur laut', 'timur', 'tenggara', 'selatan', 'barat daya', 'barat', 'barat laut'];
/** "barat daya" for a wind from 225 degrees (eight points). */
export function arahMataAngin(from: number): string {
  return MATA_ANGIN[Math.round((((from % 360) + 360) % 360) / 45) % 8];
}

/**
 * M-F141 (Tristan 1 Des: the arrows were uncomfortable to look at): wind drawn as flowing particles, as earth.nullschool,
 * Windy and leaflet-velocity (Esri WindJS) do. A screen grid every `sel` px holds the wind as a step in pixels per frame;
 * particles read it by bilinear interpolation. The step depends on the wind speed only (not the zoom), so a city view and
 * the whole country flow at a readable pace: 0.4-3 px a frame at 15 frames a second.
 */
export interface MedanLayar { kolom: number; baris: number; sel: number; dx: Float32Array; dy: Float32Array; ada: Uint8Array }

export function pxPerBingkai(speedMs: number): number {
  return Math.min(3, Math.max(0.4, 0.25 + speedMs * 0.3));
}

export function medanLayar(w: WindFile, h: number, lebar: number, tinggi: number, sel: number,
  keLonLat: (x: number, y: number) => [number, number]): MedanLayar {
  const kolom = Math.ceil(lebar / sel) + 1, baris = Math.ceil(tinggi / sel) + 1;
  const dx = new Float32Array(kolom * baris), dy = new Float32Array(kolom * baris), ada = new Uint8Array(kolom * baris);
  for (let r = 0; r < baris; r++) {
    for (let c = 0; c < kolom; c++) {
      const [lon, lat] = keLonLat(c * sel, r * sel);
      const a = windAt(w, lon, lat, h);
      if (!a) continue;
      const k = r * kolom + c, v = pxPerBingkai(a.speed), rad = (((a.from + 180) % 360) * Math.PI) / 180;
      dx[k] = Math.sin(rad) * v; dy[k] = -Math.cos(rad) * v; ada[k] = 1; // screen y grows downwards
    }
  }
  return { kolom, baris, sel, dx, dy, ada };
}

/** The step at a screen point, bilinear between the four grid nodes; null outside the grid or where wind is missing. */
export function langkahDi(m: MedanLayar, x: number, y: number): [number, number] | null {
  const gx = x / m.sel, gy = y / m.sel;
  if (gx < 0 || gy < 0 || gx > m.kolom - 1 || gy > m.baris - 1) return null;
  const c = Math.min(m.kolom - 2, Math.floor(gx)), r = Math.min(m.baris - 2, Math.floor(gy));
  const fx = gx - c, fy = gy - r;
  const k00 = r * m.kolom + c, k10 = k00 + 1, k01 = k00 + m.kolom, k11 = k01 + 1;
  if (!m.ada[k00] || !m.ada[k10] || !m.ada[k01] || !m.ada[k11]) return null;
  const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), d = (1 - fx) * fy, e = fx * fy;
  return [m.dx[k00] * a + m.dx[k10] * b + m.dx[k01] * d + m.dx[k11] * e, m.dy[k00] * a + m.dy[k10] * b + m.dy[k01] * d + m.dy[k11] * e];
}

/**
 * Particles for a view: one per 650 square px, at most 900. leaflet-velocity uses one per 300 on a plain map; over
 * Breeva's coloured roads and place markers that read as rain, so the field is half as dense with longer trails.
 */
export function jumlahPartikel(lebar: number, tinggi: number): number {
  return Math.min(900, Math.max(40, Math.round((lebar * tinggi) / 650)));
}

export const UMUR_PARTIKEL = 100;

export interface Partikel { x: number; y: number; umur: number }

/** One frame for one particle: the segment to draw, or null after reseeding it (too old, or outside the wind). */
export function gerakPartikel(p: Partikel, m: MedanLayar, lebar: number, tinggi: number, acak: () => number): [number, number, number, number] | null {
  const v = p.umur < UMUR_PARTIKEL ? langkahDi(m, p.x, p.y) : null;
  if (!v || p.x < 0 || p.y < 0 || p.x > lebar || p.y > tinggi) {
    p.x = acak() * lebar; p.y = acak() * tinggi; p.umur = Math.floor(acak() * UMUR_PARTIKEL * 0.5);
    return null;
  }
  const x0 = p.x, y0 = p.y;
  p.x += v[0]; p.y += v[1]; p.umur++;
  return [x0, y0, p.x, p.y];
}

/**
 * M-D251 (Tristan 3 Dec, a friend's laptop: still wind with two long straight lines across the map): with
 * prefers-reduced-motion each particle is drawn once as a still streak of up to `langkah` steps. When a particle left the
 * screen during those steps, gerakPartikel reseeded it at a random spot and the streak was drawn from its start to that
 * spot, a line across the whole map. The streak now ends at the last real step. Returns [x0, y0, x1, y1, band] or null.
 */
export function goresanDiam(p: Partikel, m: MedanLayar, lebar: number, tinggi: number, acak: () => number, langkah = 8): [number, number, number, number, number] | null {
  p.umur = 0;
  const x0 = p.x, y0 = p.y;
  let x1 = x0, y1 = y0, pita = -1;
  for (let k = 0; k < langkah; k++) {
    const s = gerakPartikel(p, m, lebar, tinggi, acak);
    if (!s) break;
    x1 = s[2]; y1 = s[3]; pita = pitaLangkah(s[2] - s[0], s[3] - s[1]);
  }
  return pita < 0 ? null : [x0, y0, x1, y1, pita];
}

/**
 * M-D74 (Tristan 2 Dec: on the satellite map the particles were "saru dan ga keliatan"): each particle is coloured by the
 * wind speed where it is. Its step per frame is pxPerBingkai(speed), so the band comes from the step length with no extra
 * lookup, and a frame draws one stroke per band (5) instead of one. Bands in km/h, as the label speaks.
 */
export const PITA_KMJ = [5, 10, 20, 30] as const;
const BATAS_LANGKAH = PITA_KMJ.map((k) => pxPerBingkai(k / 3.6));

/** Band 0..4 of a particle step (dx, dy in px per frame): <5, 5-10, 10-20, 20-30, >=30 km/h. */
export function pitaLangkah(dx: number, dy: number): number {
  const l = Math.hypot(dx, dy);
  let i = 0;
  while (i < BATAS_LANGKAH.length && l >= BATAS_LANGKAH[i]) i++;
  return i;
}

/**
 * Colours of the 5 bands, calm to strong (blue, cyan, green, yellow, red, as Windy and earth.nullschool). terang = drawn
 * over a dark base (satellite imagery or dark mode): light, saturated tones; otherwise darker tones for the light map.
 */
export function warnaPita(terang: boolean): readonly string[] {
  return terang
    ? ['#e0f2fe', '#67e8f9', '#86efac', '#fde047', '#fb7185']
    : ['#0284c7', '#0e7490', '#15803d', '#b45309', '#be123c'];
}

/** Stroke settings per base: over imagery the lines are a little wider and more opaque so they stand out. */
export function gayaGaris(terang: boolean): { alpha: number; lebar: number } {
  return terang ? { alpha: 0.9, lebar: 1.6 } : { alpha: 0.7, lebar: 1.2 };
}
