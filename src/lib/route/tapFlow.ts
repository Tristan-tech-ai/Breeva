/**
 * What a tap on the map means while on-device routing is on (pure; used by WalkRouteLayer and tested):
 * without a fixed destination the first tap is the start and the second the destination; with one (a school chosen
 * from the list) every tap is a new start towards it.
 */
export interface P { lat: number; lng: number }
export interface TapState { start: P | null; fixed: (P & { name: string }) | null }
export interface TapResult { state: TapState; compute: { from: P; to: P } | null; prompt: string | null }

export function onTap(s: TapState, ll: P): TapResult {
  if (s.fixed) return { state: { start: null, fixed: s.fixed }, compute: { from: ll, to: { lat: s.fixed.lat, lng: s.fixed.lng } }, prompt: null };
  if (!s.start) return { state: { start: ll, fixed: null }, compute: null, prompt: 'Ketuk tujuan.' };
  return { state: { start: null, fixed: null }, compute: { from: s.start, to: ll }, prompt: null };
}

/**
 * A start given by the app instead of a tap (the user's position, task F1-18): with a fixed destination it acts as a
 * tap on the start and the route is computed at once; without one, or without a start, nothing happens (the user taps).
 */
export function startFrom(s: TapState, start: P | null): TapResult | null {
  if (!s.fixed || !start) return null;
  return onTap(s, start);
}

/** Choosing (or clearing) a fixed destination forgets a half-set start. */
export function chooseDest(d: (P & { name: string }) | null): { state: TapState; prompt: string } {
  return {
    state: { start: null, fixed: d },
    prompt: d ? `Tujuan: ${d.name}. Ketuk titik berangkat di peta (rumah, kos, atau halte).` : 'Ketuk titik berangkat di peta.',
  };
}

/**
 * T12-120 (Tristan 3 Dec): whether a tap by the user is taken by the route layer. Without a fixed destination every tap is
 * (start, then destination). With one, a tap is a start only when the page lets taps give it (Beranda: while the Dari
 * field has no start) and, with `kunci`, only until a route to it is on screen; a refused tap is an ordinary map tap.
 */
export function ketukDiterima(s: TapState, o: { ketukAsal: boolean; kunci: boolean; adaRute: boolean }): boolean {
  if (!s.fixed) return true;
  if (!o.ketukAsal) return false;
  return !(o.kunci && o.adaRute);
}
