/**
 * M-D231 (3 Dec 2026): work that may wait until the map is still. The national exhaust tiles next to a pilot region (new
 * work since the strip next to Kota Bogor is coloured) are asked for only once no pinch, zoom or pan has run for `jedaMs`,
 * so they do not compete with a gesture on the pilot map (Beranda Kota Bogor is the screen of the final).
 * Pure: the timer functions are passed in, so it is tested without a map.
 */
export interface TungguDiam {
  /** a gesture started (movestart, zoomstart) */
  mulai(): void;
  /** a gesture ended (moveend, zoomend): still after `jedaMs` unless another starts */
  selesai(): void;
  /** resolves at once when the map is still, else when it becomes still */
  diam(): Promise<void>;
  /** drops the timer; waiting work is released so nothing hangs */
  hapus(): void;
}

export function buatTungguDiam(jedaMs = 400, atur: (f: () => void, ms: number) => unknown = setTimeout,
  batal: (t: unknown) => void = (t) => clearTimeout(t as ReturnType<typeof setTimeout>)): TungguDiam {
  let bergerak = false;
  let t: unknown = null;
  let antre: Array<() => void> = [];
  const lepas = () => { const a = antre; antre = []; a.forEach((f) => f()); };
  return {
    mulai() { bergerak = true; if (t != null) { batal(t); t = null; } },
    selesai() {
      if (t != null) batal(t);
      t = atur(() => { t = null; bergerak = false; lepas(); }, jedaMs);
    },
    diam() { return !bergerak && t == null ? Promise.resolve() : new Promise<void>((r) => { antre.push(r); }); },
    hapus() { if (t != null) batal(t); t = null; bergerak = false; lepas(); },
  };
}
