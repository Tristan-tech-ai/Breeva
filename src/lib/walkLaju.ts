/**
 * M-D113 (Tristan 2 Des, photo of a motorcycle trip: "0,00 KM" after half a minute on the road): the tracker dropped every
 * GPS fix faster than twice the walking speed as a jump, also on a motorcycle, so a motor trip never covered any distance.
 */

/** Fastest believable speed of a motorcycle between two fixes, m/s (126 km/h): anything faster is a GPS jump. */
export const BATAS_LONCAT_MOTOR_MPS = 35;

/** Speed above which a new fix is dropped: walking keeps its anti-cheat cap (twice maxSpeed); a motorcycle only drops jumps. */
export function batasLaju(transport: string | null | undefined, maxSpeed: number): number {
  return transport === 'motorcycle' ? BATAS_LONCAT_MOTOR_MPS : maxSpeed * 2;
}

/** The note at the end of a motorcycle trip: distance and time, and that a motor trip earns no points. */
export function ringkasMotor(distanceMeters: number, durationSeconds: number): string {
  const km = (distanceMeters / 1000).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const menit = Math.max(1, Math.round(durationSeconds / 60));
  return `Perjalanan motor selesai: ${km} km dalam ${menit} menit. Motor tidak diberi poin dan tidak masuk riwayat jalan kaki.`;
}
