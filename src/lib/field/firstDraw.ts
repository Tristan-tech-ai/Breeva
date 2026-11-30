import { FIELD_DRAWN_EVENT } from './source';

/** Event the field layer sends when the region in view cannot be drawn (manifest or cells failed): nothing waits longer. */
export const FIELD_FAILED_EVENT = 'breeva:field-failed';

/**
 * Last resort only. The base map and the other regions wait for the first coloured roads so they do not take the
 * bandwidth first; a 5-6 s timer used to end that wait on a slow 3G link (first roads after about 30 s), and then 250 KB
 * of base tiles and the second region competed with the road tiles (F1-51, lambat3g_urutan_2026-11-18.json). A failure
 * now ends the wait through FIELD_FAILED_EVENT, so the timer can be long.
 */
export const FIRST_DRAW_FALLBACK_MS = 40_000;

/** Event the route layer sends when a route request has finished, with routes or with an error (F1-53). */
export const ROUTE_SETTLED_EVENT = 'breeva:route-settled';

/**
 * Last resort while a route link waits for its first route. On a slow 3G link that route needs the 1 MB walking graph
 * and arrived after about 50 s (lambat3g_worker_2026-11-18.json); a failure ends the wait through ROUTE_SETTLED_EVENT.
 */
export const ROUTE_FALLBACK_MS = 75_000;

type Target = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

/**
 * Whether the base map should wait for the first coloured roads: only when the map opens on a static-field region. With
 * a route link the map opens on the link's ends, so its start decides (M-F04, 30 Nov: a link from Tabanan, outside the
 * regions, was refused as too far and the map stayed white for 75 s while the base map waited for a route that never came).
 */
export function petaDasarMenunggu(p: { lat: number; lng: number }, regions: ReadonlyArray<{ bounds: [[number, number], [number, number]] }>): boolean {
  return regions.some((r) => p.lat >= r.bounds[0][0] && p.lat <= r.bounds[1][0] && p.lng >= r.bounds[0][1] && p.lng <= r.bounds[1][1]);
}

/**
 * Calls cb once: when the first coloured roads are drawn (or the field fails) and, with waitRoute, also the first route
 * of a route link has finished (F1-53: the base map and the other regions then leave a slow link to the router's
 * files, since the route is what the visitor opened the link for); or after ms. Returns a cleanup that removes the
 * listeners and the timer.
 */
const drawnOn = new WeakSet<object>();

/** Called with the field events: later callers of afterFirstDraw on this target need not wait (F1-69). */
export function markFieldDrawn(target: Target = window): void {
  drawnOn.add(target);
}

/**
 * Resolves once the field has drawn (or failed, or the fallback time passed); at once if it already did. Downloads that
 * are not needed for the coloured map (the POI pack) wait for this so they do not compete on a slow link.
 */
export function afterFirstDraw(target: Target = window, ms?: number): Promise<void> {
  if (drawnOn.has(target)) return Promise.resolve();
  return new Promise((resolve) => { onFirstDraw(resolve, target, ms); });
}

export function onFirstDraw(cb: () => void, target: Target = window, ms?: number, waitRoute = false): () => void {
  let done = false;
  let drawn = false;
  let routed = !waitRoute;
  const check = () => { if (done || !drawn || !routed) return; done = true; cleanup(); cb(); };
  const onDraw = () => { drawn = true; check(); };
  const onRoute = () => { routed = true; check(); };
  const onTimeout = () => { drawn = true; routed = true; check(); };
  const t = setTimeout(onTimeout, ms ?? (waitRoute ? ROUTE_FALLBACK_MS : FIRST_DRAW_FALLBACK_MS));
  target.addEventListener(FIELD_DRAWN_EVENT, onDraw);
  target.addEventListener(FIELD_FAILED_EVENT, onDraw);
  if (waitRoute) target.addEventListener(ROUTE_SETTLED_EVENT, onRoute);
  function cleanup() {
    clearTimeout(t);
    target.removeEventListener(FIELD_DRAWN_EVENT, onDraw);
    target.removeEventListener(FIELD_FAILED_EVENT, onDraw);
    target.removeEventListener(ROUTE_SETTLED_EVENT, onRoute);
  }
  return () => { done = true; cleanup(); };
}

/** Resolves when the first route of a route link has finished, or after ms (see onFirstDraw). */
export function routeSettled(target: Target = window, ms = ROUTE_FALLBACK_MS): Promise<void> {
  return new Promise((resolve) => {
    const go = () => { clearTimeout(t); target.removeEventListener(ROUTE_SETTLED_EVENT, go); resolve(); };
    const t = setTimeout(go, ms);
    target.addEventListener(ROUTE_SETTLED_EVENT, go);
  });
}

/**
 * What the field layer waits for before loading region k (F1-63): the other regions wait for othersGo (the first coloured
 * roads, and on a route link also the first route); on a route link the region in view also waits for the route, since its
 * road tiles (about 240 KB in Badung–Denpasar) otherwise share a slow 3G link with the walking graph the route card needs
 * (jalur_kritis_3g_2026-11-18.json: the graph finished last, at 29,9 s, while the tiles came in).
 */
export function regionGate(k: number, waitRoute: boolean, othersGo: Promise<void>, settled: () => Promise<void> = routeSettled): Promise<void> {
  if (k > 0) return othersGo;
  return waitRoute ? settled() : Promise.resolve();
}
