/**
 * M-D33: a region saved for offline use only works offline once the service worker controls the page: it is what answers
 * the page itself when there is no network. On a device that opens Breeva for the first time the worker may still be
 * installing when the region is saved (gladi 2 Des: "Tersimpan" showed, the phone went offline, the page did not open).
 * /status says so instead of promising an offline demo that would fail.
 */
export interface KeadaanSw { adaSw: boolean; kendali: boolean }

export function keadaanSw(nav: { serviceWorker?: { controller?: unknown } } | undefined = typeof navigator === 'undefined' ? undefined : navigator): KeadaanSw {
  const sw = nav?.serviceWorker;
  return { adaSw: !!sw, kendali: !!sw?.controller };
}

/** null when the saved region will work offline; otherwise what the presenter must do first. */
export function pesanSiapLuring(k: KeadaanSw): string | null {
  if (!k.adaSw) return 'Peramban ini tidak bisa membuka Breeva tanpa internet (tidak ada service worker). Pakai Chrome atau Safari terbaru.';
  if (!k.kendali) return 'Belum siap tanpa internet: muat ulang halaman ini sekali selagi masih ada internet, lalu periksa lagi pesan ini.';
  return null;
}
