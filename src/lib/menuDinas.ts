/**
 * M-F137 (Tristan 1 Des, for the final demo): the pages for local government were reachable only from /peta and the
 * landing page, so a demo inside the app (guest mode) had to leave it. The app menu now lists them; the priority list
 * and the sensor sites open on the region the map last showed ({wilayah}), so a phone in Bogor opens Kota Bogor.
 */
export interface ItemDinas { label: string; path: string }

export const MENU_DINAS: ItemDinas[] = [
  { label: 'Prioritas sekolah & faskes', path: '/prioritas?wilayah={wilayah}' },
  { label: 'Titik sensor berikutnya', path: '/sensor/titik?wilayah={wilayah}' },
  { label: 'Pemantauan Indonesia', path: '/pantau' },
  { label: 'Akurasi dan uji', path: '/validasi' },
];

export function isiWilayah(path: string, wilayah: string): string {
  return path.replace('{wilayah}', encodeURIComponent(wilayah));
}
