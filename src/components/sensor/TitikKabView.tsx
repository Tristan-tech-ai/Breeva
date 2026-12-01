import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import Rincian from '../viz/Rincian';
import BarChart from '../viz/BarChart';
import { formatAngka } from '../../lib/angka';
import { fieldBase } from '../../lib/field/source';
import { csvTitikKab, DIR_TITIK_KAB, jenisKataKab, kalimatKeadaanKab, kalimatTitikKab, teksSel, type DataKabTitik } from '../../lib/sensorTitik';
import type { PetaData } from './PetaTitik';

const PetaTitik = lazy(() => import('./PetaTitik'));

/**
 * M-F121: /sensor/titik for one kab/kota outside the two pilots: the blindness fog on the population grid (300 m since M-D18), the
 * measuring points that exist (citizen sensors and stations), and up to five proposed sites at schools and clinics.
 */
export default function TitikKabView({ slug, dark }: { slug: string; dark: boolean }) {
  const [data, setData] = useState<DataKabTitik | null>(null);
  const [galat, setGalat] = useState('');
  const [pilih, setPilih] = useState<number | null>(1);
  const dir = `${fieldBase()}/${DIR_TITIK_KAB}`;
  useEffect(() => {
    // the page mounts one view per kab/kota (key={slug}), so the state starts empty for each
    let batal = false;
    fetch(`${dir}/${slug}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status === 404 || r.status === 403 ? 'belum ada untuk wilayah ini' : `HTTP ${r.status}`))))
      .then((d: DataKabTitik) => { if (!batal) setData(d); }).catch((e: Error) => { if (!batal) setGalat(e.message); });
    return () => { batal = true; };
  }, [dir, slug]);
  const onPilih = useCallback((n: number) => setPilih(n), []);
  const peta = useMemo<PetaData | null>(() => (data ? {
    kabutUrl: `${dir}/${data.kabut.png}`, bounds: data.kabut.bounds, sensor: data.ukur, titik: data.titik, minZoom: 5,
    atribusi: `Kebutaan: Breeva (penduduk WorldPop 2025 ${teksSel(data.sel_m)}, sensor OpenAQ, lokasi stasiun WAQI, sekolah dan faskes OSM)`,
  } : null), [data, dir]);
  const unduh = useMemo(() => (data ? URL.createObjectURL(new Blob([csvTitikKab(data)], { type: 'text/csv;charset=utf-8' })) : ''), [data]);
  useEffect(() => () => { if (unduh) URL.revokeObjectURL(unduh); }, [unduh]);
  const titik = data?.titik.find((t) => t.peringkat === pilih) ?? null;

  if (galat) return <p className="text-sm text-red-700 dark:text-red-300">Titik sensor untuk wilayah ini gagal dimuat ({galat}).</p>;
  if (!data || !peta) return <div className="animate-pulse rounded-2xl bg-gray-200/60 dark:bg-gray-800/60" style={{ height: 'min(60svh, 520px)' }} aria-label="Memuat" />;
  const total = data.kurva_manfaat_pct[data.kurva_manfaat_pct.length - 1] ?? 0;
  return (
    <div className="space-y-3" data-titik-kab={data.slug}>
      <p className="rounded-xl bg-amber-50 px-3 py-2 text-[13px] leading-snug text-amber-900 dark:bg-amber-900/30 dark:text-amber-100" data-label-titik>
        <b>Indikatif.</b> Grid penduduk {teksSel(data.sel_m)}{data.sel_m > 250 ? ', sedikit lebih kasar dari halaman Badung–Denpasar dan Kota Bogor (250 m, bangunan OSM)' : ''}. Pada 28 sensor Bali, cara memilih titik ini lebih baik dari urutan acak pada {data.uji_metode.lolos_urutan_dari_9} dari 9 uji, tetapi besar manfaat tiap titik belum teramalkan (korelasi {formatAngka(data.uji_metode.spearman, 2, 2)}).
      </p>
      <p className="text-[13px] leading-snug">{kalimatKeadaanKab(data)}</p>
      <Suspense fallback={<div className="animate-pulse rounded-2xl bg-gray-200/60 dark:bg-gray-800/60" style={{ height: 'min(60svh, 520px)' }} />}>
        <PetaTitik data={peta} dark={dark} pilih={pilih} onPilih={onPilih} />
      </Suspense>
      <p className="text-[12px] text-gray-700 dark:text-gray-300">Oranye pekat: banyak orang tinggal jauh dari titik ukur. Titik biru: sensor warga dan stasiun yang ada. Lingkaran putus-putus bernomor: usulan sensor baru (belum ada alatnya), ketuk untuk rinciannya.</p>
      {data.titik.length === 0 && <p className="text-[13px]">Tidak ada usulan: satu titik baru mengurangi kebutaan kurang dari 0,5%.</p>}
      {titik && (
        <section className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900" aria-live="polite" data-kartu-titik>
          <p className="text-sm font-bold">{titik.peringkat}. {titik.nama} <span className="font-medium text-gray-700 dark:text-gray-300">({jenisKataKab(titik.jenis, data.sel_m)})</span></p>
          <p className="mt-1 text-[13px] leading-snug">{kalimatTitikKab(titik, data.nama)}</p>
          <a className="mt-1 inline-block text-[12px] font-semibold text-sky-800 underline dark:text-sky-300" href={`https://www.openstreetmap.org/?mlat=${titik.lat}&mlon=${titik.lon}#map=17/${titik.lat}/${titik.lon}`} target="_blank" rel="noreferrer">Lihat lokasinya di OpenStreetMap</a>
        </section>
      )}
      {data.titik.length > 0 && (
        <BarChart title={`${data.titik.length} titik pertama mengurangi kebutaan ${formatAngka(total, 1, 1)}% (kumulatif)`}
          bars={data.titik.map((t, k) => ({ label: `${t.peringkat}. ${t.nama}`, value: data.kurva_manfaat_pct[k], valueLabel: `${formatAngka(data.kurva_manfaat_pct[k], 1, 1)}%`, color: '#15803d' }))} max={100} />
      )}
      <ol className="space-y-1" aria-label="Daftar titik">
        {data.titik.map((t) => (
          <li key={t.peringkat}>
            <button type="button" onClick={() => setPilih(t.peringkat)} aria-pressed={pilih === t.peringkat}
              className={`min-h-11 w-full rounded-lg px-3 py-2 text-left text-[13px] ${pilih === t.peringkat ? 'bg-emerald-50 ring-1 ring-emerald-700 dark:bg-emerald-900/30' : 'bg-white dark:bg-gray-900'}`}>
              <b>{t.peringkat}.</b> {t.nama} · −{formatAngka(t.manfaat_pct, 1, 1)}%{t.jarak_titik_ukur_km != null ? ` · ${formatAngka(t.jarak_titik_ukur_km, 1, 1)} km dari titik ukur` : ''}
            </button>
          </li>
        ))}
      </ol>
      {data.titik.length > 0 && (
        <a href={unduh} download={`titik_sensor_${data.slug}.csv`} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-sky-800 px-4 text-[13px] font-semibold text-sky-900 dark:border-sky-300 dark:text-sky-200">
          <Download className="h-4 w-4" aria-hidden /> Unduh daftar (CSV)
        </a>
      )}
      <Rincian summary="Cara membaca dan cara menghitung">
        <div className="space-y-2 text-[13px] leading-snug">
          <p>Kebutaan sebuah sel {teksSel(data.sel_m)} = jumlah penduduknya (WorldPop 2025) dikali galat perkiraan di sana. Galat naik dengan jarak ke titik ukur terdekat, sensor warga OpenAQ atau stasiun pemantau, di dalam maupun di luar wilayah ini (variogram yang sama dengan peta kebutaan pilot).</p>
          <p>Titik dipilih satu per satu dari sekolah, PAUD/TK, rumah sakit, klinik, dan praktik dokter di OpenStreetMap ({formatAngka(data.kandidat, 0, 0)} kandidat), masing-masing yang paling banyak mengurangi kebutaan; antar titik baru paling dekat 2 km; berhenti bila tambahan manfaat di bawah 0,5%. Sekolah dan faskes yang belum ada di OpenStreetMap tidak bisa terpilih.</p>
          <p>Ini usulan awal untuk dibahas bersama dinas dan sekolah, bukan keputusan akhir. Wilayah dengan sensor sudah cukup bisa tidak punya usulan.</p>
          <p>Sumber: WorldPop 2025 (CC BY 4.0), sekolah dan faskes OpenStreetMap (ODbL), sensor warga OpenAQ, lokasi stasiun dari WAQI (hanya titiknya). Dihitung {data.dibuat.slice(0, 10)}.</p>
        </div>
      </Rincian>
      <p className="text-[12px] text-gray-700 dark:text-gray-300">
        <Link to={`/pantau/${data.slug}`} className="font-semibold text-sky-800 underline dark:text-sky-300">Kualitas udara {data.nama}</Link> ·{' '}
        <Link to="/validasi" className="font-semibold text-sky-800 underline dark:text-sky-300">Cara kami menguji akurasi</Link>
      </p>
    </div>
  );
}
