/**
 * M-D55: the air card's one-line source and data time, shown without opening the card (scenario A demos from Beranda,
 * where "ISPU 73 · Sedang" alone did not say where the number came from or which hour it describes).
 * Layer sources: 5 = Breeva field (areaReading.ts), 6 = kab/kota background (bacaanLatar.ts), 3 = WAQI stations,
 * 2 = citizen reports, 4 = ML prediction, 0 = global model.
 */
export function sumberSingkat(layerSource: number | null | undefined): string {
  switch (layerSource) {
    case 5: return 'Model Breeva per ruas';
    case 6: return 'Udara latar kab/kota';
    case 3: return 'Stasiun WAQI';
    case 2: return 'Laporan warga';
    case 4: return 'Prediksi ML';
    case 0: return 'Model global Open-Meteo';
    default: return 'Model Breeva';
  }
}

const ZONA: Record<number, string> = { 7: 'WIB', 8: 'WITA', 9: 'WIT' };

/**
 * "data 10.20 WIB" in the area's clock when its UTC offset is known, else the phone's clock without a zone; null if no time.
 * A time still ahead (the national background is the coming hour's CAMS value: Bandung read "data 11.00" at 10.33) is
 * "prakiraan", not "data".
 */
export function jamData(timestamp: string | null | undefined, utcOffsetH?: number | null, now: number = Date.now()): string | null {
  const t = Date.parse(timestamp ?? '');
  if (!Number.isFinite(t)) return null;
  const kata = t > now + 5 * 60_000 ? 'prakiraan' : 'data';
  if (utcOffsetH == null) {
    return `${kata} ${new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
  }
  const jam = new Date(t + utcOffsetH * 3_600_000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  return `${kata} ${jam}${ZONA[utcOffsetH] ? ` ${ZONA[utcOffsetH]}` : ''}`;
}

/** The whole line, e.g. "Model Breeva per ruas · data 10.20 WIB". */
export function barisSumber(layerSource: number | null | undefined, timestamp?: string | null, utcOffsetH?: number | null, now: number = Date.now()): string {
  const j = jamData(timestamp, utcOffsetH, now);
  return j ? `${sumberSingkat(layerSource)} · ${j}` : sumberSingkat(layerSource);
}
