/**
 * M-F114 (Tristan, 1 Des 2026): "Lihat kualitas udara kab/kota ini" from a map popup opened the kab/kota page, and its
 * back arrow went to /pantau (a fixed parent) instead of back to the map he came from. A back control now returns to the
 * previous page inside Breeva; only a page opened directly (QR code, typed link, new tab) goes to its fixed parent.
 * React Router's BrowserRouter keeps the position in the history stack in history.state.idx (0 = the first page).
 */
export function adaRiwayat(state: unknown = typeof window !== 'undefined' ? window.history.state : null): boolean {
  const idx = (state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' && idx > 0;
}

/** React Router's navigate: a path, or a step through the history (-1 = back). */
type Navigasi = { (delta: number): unknown; (to: string): unknown };

/** For a back button: one step back inside Breeva, else the fixed parent. */
export function kembali(navigate: Navigasi, cadangan: string, state?: unknown): void {
  if (adaRiwayat(state)) navigate(-1);
  else navigate(cadangan);
}

/** For a back <Link to={cadangan}>: keeps the link (opens the parent with no history) but steps back when it can. */
export function klikKembali(e: { preventDefault: () => void }, navigate: Navigasi, state?: unknown): void {
  if (adaRiwayat(state)) { e.preventDefault(); navigate(-1); }
}

/**
 * A link inside a Leaflet popup (plain <a href>, built outside React) as an in-app path, or null when it must stay a normal
 * link (another site, a new tab, a modifier key). Followed with the router it keeps the app loaded, so Back returns to the
 * same map instead of reloading Breeva from the start.
 */
export function tautanDalam(href: string, origin: string, opsi: { target?: string; modifier?: boolean } = {}): string | null {
  if (opsi.target === '_blank' || opsi.modifier) return null;
  let u: URL;
  try { u = new URL(href, origin); } catch { return null; }
  if (u.origin !== origin) return null;
  return u.pathname + u.search + u.hash;
}
