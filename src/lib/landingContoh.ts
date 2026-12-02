import { agoWords } from './field/status';

/**
 * M-D45: the route examples on the landing page, copied from the live app (Kota Bogor, 2 Dec 2026 morning, the same
 * runs as slides 8 and 9 of the final deck), with a link that opens the same trip on the map at the current hour.
 */
export interface KartuContoh { nama: string; menit: number; km: string; asap: number | null }

export const CONTOH_JALAN = {
  dari: 'Tegallega',
  ke: 'Tugu Kujang',
  kapan: '2 Des 2026 pagi',
  tautan: '/peta?rute=-6.58800,106.81300~-6.60131,106.80534',
  kartu: [
    { nama: 'Tercepat', menit: 28, km: '2,21', asap: null },
    { nama: 'Seimbang', menit: 31, km: '2,42', asap: -76 },
    { nama: 'Paling sedikit asap', menit: 33, km: '2,55', asap: -77 },
  ] as KartuContoh[],
};

export const CONTOH_MOTOR = {
  dari: 'Sindang Barang',
  ke: 'Universitas Pakuan',
  jam: '06.45',
  zonaMenit: 1,
  zonaM: 340,
  kapan: '2 Des 2026 pagi',
  tautan: '/peta?rute=-6.58350,106.76000~-6.59965,106.81177&moda=motor&berangkat=06:45',
};

/** Extra time against the fastest card, from the minutes the cards show: two cards both at 36 min are "sama cepat". */
export function tambahMenit(patokan: number, menit: number): string {
  const d = Math.round(menit) - Math.round(patokan);
  return d <= 0 ? 'sama cepat' : `+${d} menit`;
}

/** "diperbarui 12 menit lalu" from an ISO time; null when unknown, so the page says nothing rather than a wrong age. */
export function teksUmur(iso: string | null | undefined, now: Date): string | null {
  const t = Date.parse(iso ?? '');
  if (!Number.isFinite(t)) return null;
  const min = (now.getTime() - t) / 60000;
  if (min < 0) return 'diperbarui baru saja';
  return `diperbarui ${agoWords(min)} lalu`;
}
