/**
 * T9: routes outside the two pilot regions, computed on the phone in the national exhaust worker
 * (asapNasional.worker.ts, { type: 'rute' }). One worker for the page; its tiles stay cached per hour.
 *
 * M-F02 (Tristan, 30 Nov: long routes did not appear): walks were capped at 6 km because the tiles were the whole box
 * around both ends; the tiles now follow a corridor along the trip (koridor.ts), walks go to 25 km and motorcycles,
 * which had no route at all outside the pilot regions, to 40 km.
 */
import { fieldBase } from '../field/source';
import type { WalkRoute } from '../route/client';
import { meterAntara } from '../route/perjalanan';
import type { RuteReq } from '../../workers/asapNasional.worker';
import type { ModaNasional } from './cariNasional';

/** Longest straight-line trip the phone routes outside the pilot regions, km (bench m_f02_bangku_koridor.json). */
export const BATAS_NASIONAL_KM: Record<ModaNasional, number> = { walk: 25, motor: 40 };
/** The walking limit, for callers that only walk (Beranda's start from the user's position). */
export const BATAS_JALAN_NASIONAL_KM = BATAS_NASIONAL_KM.walk;
const INDONESIA = { s: -11, w: 95, n: 6, e: 141.2 };

/** What the route cards say outside the pilot regions: what the numbers lack. */
export const CATATAN_NASIONAL = 'Rute perkiraan di luar Badung–Denpasar dan Kota Bogor: jumlah kendaraan ditaksir dari jenis jalan (bukan hitungan per ruas), angin dari prakiraan, gang dan jalan setapak yang tidak ada di peta jalan nasional tidak ikut, dan belum ada alat ukur pinggir jalan di sini.';
/** M-D110 (Tristan 2 Des, a motor trip in north Bali: "katanya ada dua angka?"): the first words say why the Dua angka
 * card is missing here; it used to be the last sentence of the note. */
export const TANPA_DUA_ANGKA = 'Kartu Dua angka (asap motormu yang dihirup warga) baru ada di Kota Bogor dan Badung–Denpasar, karena butuh data permukiman per jalan. Di sini rute motor hanya menimbang asap yang kamu hirup.';
/** The same for motor routes, which also lack the harga hirup there. */
export const CATATAN_NASIONAL_MOTOR = `${TANPA_DUA_ANGKA} ${CATATAN_NASIONAL} Gang hanya dilewati dekat titik berangkat dan tujuan, dan jalan tol tidak dipakai.`;
/** "Cara menghitung" of motor routes outside the pilot regions (the pilot text names harga hirup and the Darurat card). */
export const CARA_MOTOR_NASIONAL = 'Motor di luar Kota Bogor dan Badung–Denpasar: rute dipilih menurut asap kendaraan yang kamu hirup, seperti jalan kaki; jalan satu arah ditaati, jalan tol tidak dipakai, dan gang hanya dilewati dekat titik berangkat dan tujuan. Harga hirup (asapmu yang dihirup warga) dan rute Darurat belum ada di sini.';

export const diIndonesia = (p: { lat: number; lng: number }) => p.lat >= INDONESIA.s && p.lat <= INDONESIA.n && p.lng >= INDONESIA.w && p.lng <= INDONESIA.e;

const namaModa: Record<ModaNasional, string> = { walk: 'jalan kaki', motor: 'motor' };

/** Whether a trip from a to b can be routed here (both in Indonesia, not too far apart); else the reason in words. */
export function bolehRuteNasional(a: { lat: number; lng: number }, b: { lat: number; lng: number }, moda: ModaNasional = 'walk'): { boleh: true } | { boleh: false; alasan: string } {
  if (!diIndonesia(a) || !diIndonesia(b)) return { boleh: false, alasan: 'Rute di perangkat hanya untuk wilayah Indonesia.' };
  const km = meterAntara(a, b) / 1000;
  const batas = BATAS_NASIONAL_KM[moda];
  if (km > batas) {
    const saran = moda === 'walk' ? ` Untuk jarak ini pilih Motor (paling jauh ${BATAS_NASIONAL_KM.motor} km).` : '';
    return { boleh: false, alasan: `Rute ${namaModa[moda]} di luar Badung–Denpasar dan Kota Bogor paling jauh ${batas} km garis lurus (titikmu ${km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km), karena peta jalannya dihitung di ponselmu.${saran}` };
  }
  return { boleh: true };
}

let worker: Worker | null = null;
let seq = 0;

/** Routes from a to b at this hour; progress(selesai, total) while the tiles' exhaust is computed. */
export function ruteNasional(
  a: { lat: number; lng: number }, b: { lat: number; lng: number }, progres?: (selesai: number, total: number) => void, moda: ModaNasional = 'walk',
): Promise<{ routes: WalkRoute[]; ms: number; ubin: number }> {
  worker ??= new Worker(new URL('../../workers/asapNasional.worker.ts', import.meta.url), { type: 'module' });
  const w = worker;
  const id = ++seq;
  const now = new Date();
  const msg: RuteReq = {
    type: 'rute', id, base: fieldBase(), from: a, to: b, moda,
    hourLocal: (now.getUTCHours() + Math.round(a.lng / 15) + 24) % 24, hourKey: now.toISOString().slice(0, 13),
  };
  return new Promise((resolve, reject) => {
    const dengar = (ev: MessageEvent<{ id: number; type?: string; selesai?: number; total?: number; routes?: WalkRoute[]; ms?: number; ubin?: number; galat?: string }>) => {
      const d = ev.data;
      if (d.id !== id) return;
      if (d.type === 'progres') { progres?.(d.selesai ?? 0, d.total ?? 0); return; }
      if (d.type !== 'rute') return;
      w.removeEventListener('message', dengar);
      if (d.galat) reject(new Error(d.galat));
      else resolve({ routes: d.routes ?? [], ms: d.ms ?? 0, ubin: d.ubin ?? 0 });
    };
    w.addEventListener('message', dengar);
    w.postMessage(msg);
  });
}
