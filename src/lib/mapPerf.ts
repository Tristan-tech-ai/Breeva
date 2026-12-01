/**
 * N-41: map settings that keep zooming smooth on a phone (measured with .claude/loop/lag_ukur.mjs, 6x CPU, 412 px):
 *  - grid layers drawn by the CPU (vector basemap, coloured roads) render only after a zoom ends, not at every level a
 *    pinch passes through, and keep one ring of off-screen tiles instead of two;
 *  - no tile fade-in (Leaflet re-styles every loading tile on every frame while it fades).
 */
export const UBIN_HEMAT = { updateWhenZooming: false, keepBuffer: 1 } as const;
/**
 * M-F09 (uji Chrome 30 Nov): Leaflet's default inertiaMaxSpeed is Infinity, so a very fast drag threw the map 175,079 px
 * away (a white map). Capped at 2000 px/s with the default deceleration of 3000 px/s^2, a fling glides at most
 * 2000^2 / (2 x 3000) = 667 px.
 */
export const INERSIA_MAKS_PX_S = 2000;
/**
 * M-F134 (Tristan 1 Des): dragged sideways far enough, Leaflet shows the next copy of the world; the base map tiles wrap
 * into it but the data layers (coloured roads, markers, polygons) live only in the first copy, so that Indonesia was
 * empty. worldCopyJump keeps the view in the first copy while dragging (Leaflet moves the pane back by one world width),
 * so every layer stays visible with no extra drawing or fetching.
 */
export const PETA_HEMAT = { fadeAnimation: false, inertiaMaxSpeed: INERSIA_MAKS_PX_S, worldCopyJump: true } as const;

/** N-41: pixel ratio for the vector basemap tiles. Phones are mostly DPR 3: each tile drawn on the main thread then has
 * 9x the pixels of DPR 1; capped at 2 it has 4x (55% fewer pixels to fill per zoom), still sharp. */
export function dprPetaDasar(dpr: number = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1): number {
  return Math.min(2, Math.max(1, dpr));
}

/** M-F11: lowest zoom of the main map (all of Indonesia fits from zoom 4). */
export const PETA_MIN_ZOOM = 4;
