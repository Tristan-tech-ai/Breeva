/**
 * M-D07: a facility point that lies on the carriageway (closer to the nearest road's centreline than half its width) is
 * moved at right angles to the edge of the carriageway before its exposure is computed. Buildings and gates do not stand
 * on the road; a point there (SLB Bina Mandiri, Kota Bogor: 1 m from a national road's centreline) overstated it.
 * Pure: roads are [lon, lat] polylines with a carriageway width in metres (null = 4 m).
 */

export interface JalanTepi { coords: number[][]; width: number | null }
export interface HasilTepi { lat: number; lon: number; dM: number; setengahM: number; geserM: number }

const M_LAT = 110574;
const M_LON_EQ = 111320;
const SEL = 0.002; // grid cell, about 220 m
export const LEBAR_KOSONG_M = 4;

export interface IndeksJalan { jalan: JalanTepi[]; sel: Map<string, number[]> }

/** Grid of the road pieces, so a point checks only the roads near it. */
export function indeksJalan(jalan: JalanTepi[]): IndeksJalan {
  const sel = new Map<string, number[]>();
  jalan.forEach((j, k) => {
    const kunci = new Set<string>();
    for (let i = 0; i < j.coords.length; i++) {
      const [x, y] = j.coords[i];
      kunci.add(`${Math.floor(y / SEL)}:${Math.floor(x / SEL)}`);
      if (i + 1 < j.coords.length) {
        const [x2, y2] = j.coords[i + 1];
        const n = Math.ceil(Math.max(Math.abs(x2 - x), Math.abs(y2 - y)) / (SEL / 2));
        for (let q = 1; q < n; q++) kunci.add(`${Math.floor((y + (q / n) * (y2 - y)) / SEL)}:${Math.floor((x + (q / n) * (x2 - x)) / SEL)}`);
      }
    }
    for (const c of kunci) { const a = sel.get(c); if (a) a.push(k); else sel.set(c, [k]); }
  });
  return { jalan, sel };
}

/** The point, moved to the carriageway edge of its nearest road when it lies on the carriageway; else unchanged. */
export function keTepiJalan(p: { lat: number; lon: number }, idx: IndeksJalan): HasilTepi {
  const mLon = M_LON_EQ * Math.cos((p.lat * Math.PI) / 180);
  const ci = Math.floor(p.lat / SEL), cj = Math.floor(p.lon / SEL);
  const calon = new Set<number>();
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const k of idx.sel.get(`${ci + di}:${cj + dj}`) ?? []) calon.add(k);
  // nearest piece in metres around the point: closest point (cx, cy) and the piece direction (ux, uy)
  let best = { d: Infinity, cx: 0, cy: 0, ux: 1, uy: 0, w: LEBAR_KOSONG_M };
  for (const k of calon) {
    const j = idx.jalan[k];
    for (let i = 0; i + 1 < j.coords.length; i++) {
      const ax = (j.coords[i][0] - p.lon) * mLon, ay = (j.coords[i][1] - p.lat) * M_LAT;
      const bx = (j.coords[i + 1][0] - p.lon) * mLon, by = (j.coords[i + 1][1] - p.lat) * M_LAT;
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      if (len2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
      const cx = ax + t * dx, cy = ay + t * dy, d = Math.hypot(cx, cy);
      if (d < best.d) {
        const len = Math.sqrt(len2);
        best = { d, cx, cy, ux: dx / len, uy: dy / len, w: j.width != null && j.width > 0 ? j.width : LEBAR_KOSONG_M };
      }
    }
  }
  const setengah = best.w / 2;
  if (!(best.d < setengah)) return { lat: p.lat, lon: p.lon, dM: best.d, setengahM: setengah, geserM: 0 };
  // away from the centreline: from the closest point through the facility; on the line itself, to the left of the road
  let vx = -best.cx, vy = -best.cy;
  const n = Math.hypot(vx, vy);
  if (n < 0.01) { vx = -best.uy; vy = best.ux; } else { vx /= n; vy /= n; }
  const nx = best.cx + vx * setengah, ny = best.cy + vy * setengah;
  return { lat: p.lat + ny / M_LAT, lon: p.lon + nx / mLon, dM: best.d, setengahM: setengah, geserM: Math.hypot(nx, ny) };
}
