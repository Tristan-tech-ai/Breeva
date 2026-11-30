// Onboarding tour layout (M-F69). The card used to sit just below (or 160 px above) its target with no clamp, so on a
// 360x740 phone the /profile steps whose targets lie below the fold ("Peta aktivitas", "Dampak lingkungan") put the card
// off screen: a first-time guest saw only the dark backdrop. The card now always stays inside the viewport, and a step
// whose target is not fully visible scrolls it to the middle first.

export interface Kotak {
  top: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

export const TINGGI_KARTU_TUR = 160;
const TEPI = 16;

/** Card position for a target rect in a viewport; top is clamped so the whole card is visible. */
export function posisiKartuTur(rect: Kotak, lebarLayar: number, tinggiLayar: number) {
  const pad = 8;
  const width = Math.min(320, lebarLayar - 32);
  const ruangBawah = tinggiLayar - rect.bottom;
  const ideal = ruangBawah > TINGGI_KARTU_TUR + 20 ? rect.bottom + pad + 8 : rect.top - pad - TINGGI_KARTU_TUR;
  const top = Math.max(TEPI, Math.min(ideal, tinggiLayar - TINGGI_KARTU_TUR - TEPI));
  const left = Math.max(TEPI, Math.min(rect.left + rect.width / 2 - width / 2, lebarLayar - width - TEPI));
  return { top, left, width };
}

/** A step's target needs scrolling when any part of it is outside the viewport. */
export function perluGulirKeTarget(rect: Pick<Kotak, 'top' | 'bottom'>, tinggiLayar: number) {
  return rect.top < 0 || rect.bottom > tinggiLayar;
}
