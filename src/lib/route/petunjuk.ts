/**
 * M-D16: turn-by-turn directions in Indonesian for a route computed on the phone, from the shape of its line. The phone's
 * road graph carries no street names, so the directions say the turn and the distance ("Belok kiri, lalu 180 m"), not the
 * street. A turn is a change of heading of at least BELOK_MIN degrees within BELOK_JENDELA_M metres, measured between the
 * headings ARAH_M metres before and after the point, so a curving road or a jagged OSM line is not read as a turn. The
 * codes are those of TurnByTurn.tsx (0 left, 1 right, 2/3 sharp, 4/5 slight, 6 straight, 7 roundabout, 11 arrival).
 * M-D23: a roundabout (a stretch of `jalan` with an exit number) is one step, "Di bundaran, ambil keluar ke-2 ke ...",
 * and the bends of its circle, the turn into it and the turn out of it are not read as turns.
 */
import type { Coordinate, RouteInstruction } from '../../types';
import { jalanPada } from './namaJalan';

const R = 6371008.8;
export const BELOK_MIN = 35;
export const ARAH_M = 15;
const BELOK_JENDELA_M = 25;
const TAJAM = 120;
const AGAK = 55;

function jarakM(a: Coordinate, b: Coordinate): number {
  const p1 = (a.lat * Math.PI) / 180, p2 = (b.lat * Math.PI) / 180;
  const dp = p2 - p1, dl = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function arah(a: Coordinate, b: Coordinate): number {
  const p1 = (a.lat * Math.PI) / 180, p2 = (b.lat * Math.PI) / 180, dl = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Signed change of heading from h1 to h2 in degrees, -180..180 (positive = to the right). */
export function beda(h1: number, h2: number): number {
  return ((h2 - h1 + 540) % 360) - 180;
}

/** Point at `m` metres along the line from vertex i (backwards when m < 0), as a coordinate. */
function titikPada(pts: Coordinate[], kum: number[], i: number, m: number): Coordinate {
  const target = Math.min(kum[kum.length - 1], Math.max(0, kum[i] + m));
  let j = 1;
  while (j < pts.length - 1 && kum[j] < target) j++;
  const seg = kum[j] - kum[j - 1];
  const f = seg > 0 ? (target - kum[j - 1]) / seg : 0;
  return { lat: pts[j - 1].lat + f * (pts[j].lat - pts[j - 1].lat), lng: pts[j - 1].lng + f * (pts[j].lng - pts[j - 1].lng) };
}

/** The turn kind for a signed change of heading (positive = right). */
export function jenisBelok(d: number): { type: number; teks: string } {
  const a = Math.abs(d), kanan = d > 0;
  if (a >= TAJAM) return { type: kanan ? 3 : 2, teks: kanan ? 'Belok tajam ke kanan' : 'Belok tajam ke kiri' };
  if (a >= AGAK) return { type: kanan ? 1 : 0, teks: kanan ? 'Belok kanan' : 'Belok kiri' };
  return { type: kanan ? 5 : 4, teks: kanan ? 'Agak ke kanan' : 'Agak ke kiri' };
}

/** "180 m", "1,2 km" (Indonesian decimals). */
export function teksJarak(m: number): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

/**
 * The directions of a route: a first step ("Jalan lurus ..."), one per turn, and the arrival. `distance` of a step is the
 * distance from it to the next step; `waypoint_index` the vertex where it happens; `duration` in proportion to distance.
 */
export function petunjukBelok(pts: Coordinate[], totalS: number, jalan?: ReadonlyArray<readonly [number, string, number?]>): RouteInstruction[] {
  if (pts.length < 2) return [];
  const kum = [0];
  for (let i = 1; i < pts.length; i++) kum.push(kum[i - 1] + jarakM(pts[i - 1], pts[i]));
  const total = kum[kum.length - 1];
  if (!(total > 0)) return [];
  // M-D23: roundabouts on the route, from the first coordinate of their stretch to the first of the next one
  const bundaran: Array<{ a: number; b: number; keluar: number }> = [];
  jalan?.forEach((r, k) => {
    if (r[2] === undefined) return;
    const a = Math.min(pts.length - 1, Math.max(0, r[0]));
    const b = Math.min(pts.length - 1, k + 1 < jalan.length ? jalan[k + 1][0] : pts.length - 1);
    if (b > a) bundaran.push({ a, b, keluar: r[2] });
  });
  const diBundaran = (i: number) => bundaran.some((r) => kum[i] >= kum[r.a] - BELOK_JENDELA_M && kum[i] <= kum[r.b] + BELOK_JENDELA_M);
  // candidate turns: heading change measured ARAH_M before and after each vertex
  const calon: Array<{ i: number; d: number }> = [];
  for (let i = 1; i < pts.length - 1; i++) {
    if (kum[i] < ARAH_M || total - kum[i] < ARAH_M / 2 || diBundaran(i)) continue;
    const h1 = arah(titikPada(pts, kum, i, -ARAH_M), pts[i]);
    const h2 = arah(pts[i], titikPada(pts, kum, i, ARAH_M));
    const d = beda(h1, h2);
    if (Math.abs(d) >= BELOK_MIN) calon.push({ i, d });
  }
  // one turn per bend: of candidates within BELOK_JENDELA_M of each other keep the sharpest
  const belok: Array<{ i: number; d: number }> = [];
  for (const c of calon) {
    const prev = belok[belok.length - 1];
    if (prev && kum[c.i] - kum[prev.i] < BELOK_JENDELA_M) { if (Math.abs(c.d) > Math.abs(prev.d)) belok[belok.length - 1] = c; }
    else belok.push(c);
  }
  // M-D22: the street walked into after a turn (read 15 m past it, past the corner), named when it differs from the one before
  const vertexPada = (m: number) => { let j = 0; while (j < kum.length - 1 && kum[j + 1] <= m) j++; return j; };
  // at least the next point: the line may begin with the walker's own point, joined to the road by a short link without a name
  const namaSesudah = (i: number) => jalanPada(jalan, Math.min(pts.length - 1, Math.max(i + 1, vertexPada(kum[i] + ARAH_M))));
  const namaSebelum = (i: number) => jalanPada(jalan, vertexPada(Math.max(0, kum[i] - ARAH_M)));
  type Langkah = { i: number; belok?: number; bundar?: { b: number; keluar: number } };
  const langkah: Langkah[] = [...belok.map((b) => ({ i: b.i, belok: b.d })), ...bundaran.map((r) => ({ i: r.a, bundar: r }))].sort((x, y) => x.i - y.i);
  // the first step walks off along the first street, unless the route begins on a roundabout
  if (!langkah.length || langkah[0].i > 0) langkah.unshift({ i: 0 });
  const out: RouteInstruction[] = [];
  langkah.forEach((l, k) => {
    const i = l.i, jarak = kum[k + 1 < langkah.length ? langkah[k + 1].i : pts.length - 1] - kum[i];
    let type: number, teks: string;
    if (l.bundar) {
      // the exit's street: the stretch the route takes after the roundabout
      const nama = l.bundar.keluar > 0 ? jalanPada(jalan, Math.min(pts.length - 1, l.bundar.b)) : '';
      type = 7;
      teks = l.bundar.keluar > 0 ? `Di bundaran, ambil keluar ke-${l.bundar.keluar}${nama ? ` ke ${nama}` : ''}` : 'Masuk bundaran';
    } else {
      const step = l.belok === undefined ? { type: 6, teks: 'Jalan lurus' } : jenisBelok(l.belok);
      const nama = namaSesudah(i);
      type = step.type;
      // M-D35: a turn that keeps to the same street says so, as Valhalla does ("Turn right to stay on ...")
      teks = !nama ? step.teks : l.belok === undefined ? `${step.teks} di ${nama}` : nama !== namaSebelum(i) ? `${step.teks} ke ${nama}` : `${step.teks} untuk tetap di ${nama}`;
    }
    out.push({ text: teks, distance: Math.round(jarak), duration: Math.round((totalS * jarak) / total), type, waypoint_index: i });
  });
  out.push({ text: 'Sampai di tujuan', distance: 0, duration: 0, type: 11, waypoint_index: pts.length - 1 });
  return out;
}

/** What the phone says for a step: the turn, then how far to walk after it ("Belok kiri, lalu 180 meter"). */
export function teksLisan(i: RouteInstruction): string {
  if (i.type === 11 || i.distance < 50) return i.text;
  const jarak = i.distance < 1000 ? `${Math.round(i.distance / 10) * 10} meter` : `${(i.distance / 1000).toFixed(1).replace('.', ',')} kilometer`;
  return `${i.text}, lalu ${jarak}`;
}
