/**
 * M-F02: the route searches on the national walking graph (grafNasional.ts), for walking and, since 30 Nov, motorcycles.
 * Pure, tested.
 *
 * Motor outside the pilot regions has no harga hirup (no housing data per road there), so its cost is time and the
 * rider's own exhaust, as for walking, within a time budget; it keeps the zona napas of the pilot regions in a simpler
 * form: local streets (residential, living_street, service) only within an access distance of the start or the
 * destination, widened when a trip cannot leave otherwise. Motorways are not in the graph (no motorcycles on toll roads).
 */
import type { GrafNasional } from './grafNasional';
import { KODE_KELAS } from './ubinView';
import { KMH, MOTOR_TOP_SPEED } from '../route/cost';
import { withinBudget, type RouteResult } from '../route/router';
import { exhaustRef, walkExhaust, walkRoutes, WALK_SPEED } from '../route/walkExhaust';
import type { WalkGraph } from '../route/walkGraph';

export type ModaNasional = 'walk' | 'motor';

/** Extra time a motor route may always take, seconds (the walking 12 minutes is too much on a motorcycle). */
export const MOTOR_TAMBAH_S = 300;
/** Access distances tried for local streets around the ends, metres; Infinity lifts the rule. */
export const AKSES_M = [500, 1500, Infinity] as const;
const LOKAL = new Set(['residential', 'living_street', 'service']);
const RAD = Math.PI / 180;

/** Motor speed of edge e, m/s, by its road class. */
export function kecepatanMotor(g: GrafNasional, e: number): number {
  return (KMH[KODE_KELAS[g.kelas[e]] ?? 'residential'] ?? 20) / 3.6;
}

function meter(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const x = (lon2 - lon1) * RAD * Math.cos(((lat1 + lat2) / 2) * RAD), y = (lat2 - lat1) * RAD;
  return 6371008.8 * Math.hypot(x, y);
}

/** Motor routes from s to t: fastest first, least exhaust within the budget last; [] when unreachable. */
export function ruteMotorNasional(g: GrafNasional, s: number, t: number): { routes: RouteResult[]; aksesM: number } {
  const ref = exhaustRef(g.nox), xOf = walkExhaust(g.nox, ref);
  const wg = g as unknown as WalkGraph;
  for (const akses of AKSES_M) {
    const dekat = new Uint8Array(g.n);
    for (let u = 0; u < g.n; u++) {
      dekat[u] = akses === Infinity || meter(g.lat[u], g.lon[u], g.lat[s], g.lon[s]) <= akses || meter(g.lat[u], g.lon[u], g.lat[t], g.lon[t]) <= akses ? 1 : 0;
    }
    const routes = withinBudget(wg, s, t, {
      speed: MOTOR_TOP_SPEED,
      speedOf: (e) => kecepatanMotor(g, e),
      // M-D20: never against a one-way road (as in the pilot regions); local streets only near the ends
      allowed: (e) => g.searah[e] === 1 && (!LOKAL.has(KODE_KELAS[g.kelas[e]] ?? '') || dekat[g.target[e]] === 1),
      exposureOf: (e) => xOf(e) / ref,
      tambahS: MOTOR_TAMBAH_S,
    });
    if (routes.length) return { routes, aksesM: akses };
  }
  return { routes: [], aksesM: Infinity };
}

/** The routes of one mode from s to t, and the speed of each edge for the dose on the cards. */
export function cariRuteNasional(g: GrafNasional, s: number, t: number, moda: ModaNasional): { routes: RouteResult[]; kecepatan: (e: number) => number; aksesM?: number } {
  if (moda === 'motor') {
    const r = ruteMotorNasional(g, s, t);
    return { routes: r.routes, kecepatan: (e) => kecepatanMotor(g, e), aksesM: r.aksesM };
  }
  return { routes: walkRoutes(g as unknown as WalkGraph, s, t, g.nox), kecepatan: () => WALK_SPEED };
}
