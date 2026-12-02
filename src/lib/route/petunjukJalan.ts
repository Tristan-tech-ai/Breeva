/**
 * M-D118 (moving-GPS test 2 Dec): the turn card showed the step being travelled (its turn already behind) with that
 * step's whole length, e.g. "Belok kanan 307 m" for 280 m of riding, and "Lalu" showed the next turn with the length of
 * the step after it. Navigation apps show the next turn ahead and count the distance down to it; this works that out.
 * Instruction i is a turn at waypoint_index i followed by `distance` metres; the last is "Sampai di tujuan".
 */
import type { Coordinate, RouteInstruction } from '../../types';

const R = 6371000;
const rad = Math.PI / 180;
function meter(a: Coordinate, b: Coordinate): number {
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface LangkahNavigasi {
  /** the step being travelled: its turn is behind (spoken when it was reached) */
  indeks: number;
  /** the next turn ahead, or arrival; null only past the last instruction */
  berikut: RouteInstruction | null;
  /** metres along the line from here to that turn (to the route end when there is none) */
  sisaM: number;
  /** the turn after it, and the metres between the two */
  lalu: RouteInstruction | null;
  laluM: number | null;
}

/** Metres along the line at each waypoint. */
export function meterKumulatif(waypoints: Coordinate[]): number[] {
  const kum = [0];
  for (let i = 1; i < waypoints.length; i++) kum.push(kum[i - 1] + meter(waypoints[i - 1], waypoints[i]));
  return kum;
}

/** The step the traveller at `pos` is on, the next turn ahead with the distance to it, and the turn after it. */
export function langkahNavigasi(instructions: RouteInstruction[], waypoints: Coordinate[], pos: Coordinate | null,
  kum: number[] = meterKumulatif(waypoints)): LangkahNavigasi | null {
  if (!instructions.length) return null;
  // closest waypoint, as the card did before (planar distance is enough to pick the nearest vertex)
  let dekat = 0;
  if (pos && waypoints.length) {
    let min = Infinity;
    for (let i = 0; i < waypoints.length; i++) {
      const d = (waypoints[i].lat - pos.lat) ** 2 + (waypoints[i].lng - pos.lng) ** 2;
      if (d < min) { min = d; dekat = i; }
    }
  }
  // the position along the line: projected on the segment beside the closest vertex. A long straight road has few
  // vertices, so the closest vertex alone froze the countdown while walking it (moving-GPS test, walking 96 m).
  let sini = kum[dekat] ?? 0;
  let lewat = dekat;
  if (pos && waypoints.length > 1) {
    const cos = Math.cos(pos.lat * rad);
    const xy = (p: Coordinate) => [(p.lng - pos.lng) * cos, p.lat - pos.lat];
    let best = Infinity;
    for (const a of [dekat - 1, dekat]) {
      if (a < 0 || a + 1 >= waypoints.length) continue;
      const [ax, ay] = xy(waypoints[a]), [bx, by] = xy(waypoints[a + 1]);
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      const t = L2 > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / L2)) : 0;
      const px = ax + t * dx, py = ay + t * dy, d2 = px * px + py * py;
      if (d2 < best) { best = d2; sini = kum[a] + t * (kum[a + 1] - kum[a]); lewat = t >= 0.999 ? a + 1 : a; }
    }
  }
  let indeks = 0;
  for (let i = instructions.length - 1; i >= 0; i--) if (lewat >= instructions[i].waypoint_index) { indeks = i; break; }
  const di = (i: RouteInstruction) => kum[Math.min(Math.max(0, i.waypoint_index), kum.length - 1)] ?? 0;
  const berikut = instructions[indeks + 1] ?? null;
  const lalu = instructions[indeks + 2] ?? null;
  return {
    indeks,
    berikut,
    sisaM: Math.max(0, (berikut ? di(berikut) : kum[kum.length - 1] ?? 0) - sini),
    lalu,
    laluM: berikut && lalu ? Math.max(0, di(lalu) - di(berikut)) : null,
  };
}
