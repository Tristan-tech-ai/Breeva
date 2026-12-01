import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, Download, Activity } from 'lucide-react';
import { Seo } from '../components/Seo';
import Rincian from '../components/viz/Rincian';
import BarChart from '../components/viz/BarChart';
import { useIsDark } from '../stores/settingsStore';
import { formatAngka } from '../lib/angka';
import { fieldBase } from '../lib/field/source';
import { csvTitik, DIR_TITIK_KAB, jenisKata, namaDariSlug, tautanPantau, kalimatPeran, kalimatTitik, WILAYAH_TITIK, wilayahTitik, type DataTitik, type IndeksKabTitik, type KabTitik, type KotaTitik } from '../lib/sensorTitik';
import { kembali } from '../lib/kembali';
import type { PetaData } from '../components/sensor/PetaTitik';

const PetaTitik = lazy(() => import('../components/sensor/PetaTitik'));
const TitikKabView = lazy(() => import('../components/sensor/TitikKabView'));

/**
 * M-T06 (Rencana Induk 2, INTI): where new sensors open the most of the map's blindness, per pilot region. The fog is
 * B(x) = people x (1 + schools and clinics) x level x expected error; the pins are the greedy picks of
 * D:/breeva-ml-data/titik_sensor/titik.py. Labelled "indikatif" while the method test (M-T01) has not passed.
 */
export default function SensorTitikPage() {
  const navigate = useNavigate();
  const dark = useIsDark();
  const { search } = useLocation();
  // M-F121: ?wilayah= is a pilot page or any kab/kota (a map popup's "Titik sensor kab/kota ini"); the address keeps it
  const pilihan = useMemo(() => wilayahTitik(new URLSearchParams(search).get('wilayah')), [search]);
  const wil = 'pilot' in pilihan ? pilihan.pilot : '';
  const slugKab = 'slug' in pilihan ? pilihan.slug : null;
  const keWilayah = useCallback((w: string) => navigate({ search: `?wilayah=${w}` }, { replace: true }), [navigate]);
  const [indeksKab, setIndeksKab] = useState<IndeksKabTitik | null>(null);
  useEffect(() => {
    fetch(`${fieldBase()}/${DIR_TITIK_KAB}/indeks.json`).then((r) => (r.ok ? r.json() : null)).then(setIndeksKab).catch(() => setIndeksKab(null));
  }, []);
  const pilihanKab = useMemo(() => {
    const per = new Map<string, Array<{ slug: string; nama: string }>>();
    for (const [slug, k] of Object.entries(indeksKab?.kabkota ?? {})) {
      if (k.pilot) continue;
      const l = per.get(k.provinsi); if (l) l.push({ slug, nama: k.nama }); else per.set(k.provinsi, [{ slug, nama: k.nama }]);
    }
    return [...per.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([prov, l]) => [prov, l.sort((a, b) => a.nama.localeCompare(b.nama))] as const);
  }, [indeksKab]);
  const namaKab = slugKab ? indeksKab?.kabkota[slugKab]?.nama ?? namaDariSlug(slugKab) : null;
  // the answer is kept with the pilot it belongs to, so switching pilots shows nothing stale (no reset in the effect)
  const [hasil, setHasil] = useState<{ wil: string; data?: DataTitik; galat?: string } | null>(null);
  const data = hasil?.wil === wil ? hasil.data ?? null : null;
  const galat = hasil?.wil === wil ? hasil.galat ?? '' : '';
  const [pilihan1, setPilihan1] = useState<{ wil: string; n: number | null }>({ wil: '', n: 1 });
  const pilih = pilihan1.wil === wil ? pilihan1.n : 1;
  const setPilih = useCallback((n: number | null) => setPilihan1({ wil, n }), [wil]);
  useEffect(() => {
    if (!wil) return undefined;
    let batal = false;
    fetch(`/data/titik_sensor/${wil}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: DataTitik) => { if (!batal) setHasil({ wil, data: d }); }).catch((e: Error) => { if (!batal) setHasil({ wil, galat: e.message }); });
    return () => { batal = true; };
  }, [wil]);
  const peta = useMemo<PetaData | null>(() => (data ? {
    kabutUrl: `/data/titik_sensor/${data.kabut.png}`, bounds: data.kabut.bounds, sensor: data.sensor, titik: data.titik,
    atribusi: 'Kebutaan: Breeva (kriging sensor OpenAQ, bangunan OpenStreetMap, sekolah dan faskes OSM)',
  } : null), [data]);
  const onPilih = useCallback((n: number) => setPilih(n), [setPilih]);
  // M-T05 / M-T08: national and ten-city tables, shown once their files are published (a missing file hides the section)
  const [nasional, setNasional] = useState<KabTitik[] | null>(null);
  const [kota, setKota] = useState<KotaTitik[] | null>(null);
  useEffect(() => {
    fetch(`${fieldBase()}/v/nasional/butuh_sensor.json`).then((r) => (r.ok ? r.json() : null)).then((d) => setNasional(d?.kabkota ?? null)).catch(() => setNasional(null));
    fetch('/data/titik_sensor/sepuluh_kota.json').then((r) => (r.ok ? r.json() : null)).then((d) => setKota(d?.kota ?? null)).catch(() => setKota(null));
  }, []);
  const label = WILAYAH_TITIK.find((w) => w.name === wil)?.label ?? namaKab ?? wil;
  const titik = data?.titik.find((t) => t.peringkat === pilih) ?? null;
  const unduh = useMemo(() => (data ? URL.createObjectURL(new Blob([csvTitik(data)], { type: 'text/csv;charset=utf-8' })) : ''), [data]);
  useEffect(() => () => { if (unduh) URL.revokeObjectURL(unduh); }, [unduh]);

  return (
    <div className="min-h-screen bg-gray-50 pb-16 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <Seo title={slugKab ? `Titik sensor ${namaKab ?? ''} — Breeva` : 'Titik sensor berikutnya — Breeva'} description="Di mana sensor udara baru paling membuka kebutaan peta: setiap kabupaten/kota, ditimbang menurut orang, sekolah, dan faskes." path="/sensor/titik" />
      <header className="sticky top-0 z-10 border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-4">
          <button onClick={() => kembali(navigate, '/pantau')} aria-label="Kembali" className="-ml-1.5 rounded-lg p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <h1 className="truncate text-base font-semibold">Titik sensor berikutnya</h1>
        </div>
      </header>
      <div className="mx-auto max-w-3xl space-y-3 px-4 pt-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Wilayah">
          {WILAYAH_TITIK.map((w) => (
            <button key={w.name} aria-pressed={wil === w.name} onClick={() => { if (w.name !== wil) keWilayah(w.name); }}
              className={`rounded-full px-3 py-1.5 text-xs font-bold ${wil === w.name ? 'bg-sky-700 text-white' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}>
              {w.label}
            </button>
          ))}
          {slugKab && <span aria-current="true" className="rounded-full bg-sky-700 px-3 py-1.5 text-xs font-bold text-white" data-chip-kab>{namaKab}</span>}
        </div>
        {pilihanKab.length > 0 && (
          <label className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="font-semibold">Kabupaten/kota lain</span>
            <select value={slugKab ?? ''} onChange={(e) => { if (e.target.value) keWilayah(e.target.value); }} data-pilih-kab
              className="min-h-11 max-w-full rounded-lg border border-gray-300 bg-white px-2 text-[13px] text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100">
              <option value="">Pilih…</option>
              {pilihanKab.map(([prov, l]) => (
                <optgroup key={prov} label={prov}>
                  {l.map((k) => <option key={k.slug} value={k.slug}>{k.nama}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        {slugKab && (
          <Suspense fallback={<div className="animate-pulse rounded-2xl bg-gray-200/60 dark:bg-gray-800/60" style={{ height: 'min(60svh, 520px)' }} />}>
            <TitikKabView key={slugKab} slug={slugKab} dark={dark} />
          </Suspense>
        )}
        {(() => {
          // the region's monitoring page, prominent above the map (Tristan, 1 Des)
          const t = tautanPantau(pilihan, label);
          return (
            <Link to={t.ke} data-cta-pantau className="inline-flex min-h-11 items-center gap-2 rounded-full bg-sky-800 px-4 text-[13px] font-semibold text-white hover:bg-sky-900 dark:bg-sky-700 dark:hover:bg-sky-800">
              <Activity className="h-4 w-4" aria-hidden /> {t.teks}
            </Link>
          );
        })()}
        {galat && <p className="text-sm text-red-700 dark:text-red-300">Data titik sensor gagal dimuat ({galat}).</p>}
        {!slugKab && data && peta && (
          <>
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-[13px] leading-snug text-amber-900 dark:bg-amber-900/30 dark:text-amber-100" data-label-titik>
              <b>{data.uji_metode.teruji ? 'Teruji' : 'Indikatif'}.</b>{' '}
              {data.uji_metode.teruji
                ? 'Aturan penempatan lolos uji ulang pada 28 sensor Bali.'
                : `Pada 28 sensor Bali, aturan ini lebih baik dari urutan acak pada ${data.uji_metode.lolos_urutan_dari_9} dari 9 uji, tetapi besar manfaat tiap titik belum teramalkan (korelasi ${formatAngka(data.uji_metode.spearman, 2, 2)}).`}
            </p>
            <p className="text-[13px] leading-snug">
              {data.sensor_ada > 0
                ? `${label}: ${data.sensor_ada} sensor warga sekarang. ${formatAngka(data.cakupan['>2 km'].bangunan_pct, 1, 1)}% luas bangunan dan ${data.fasilitas_jarak['>2 km']} dari ${data.fasilitas_jarak.total} sekolah dan faskes berjarak lebih dari 2 km dari sensor.`
                : `${label}: belum ada sensor. Semua ${data.fasilitas_jarak.total} sekolah dan faskes berjarak lebih dari 2 km dari titik ukur, jadi angka peta di sini indikatif.`}
            </p>
            <Suspense fallback={<div className="animate-pulse rounded-2xl bg-gray-200/60 dark:bg-gray-800/60" style={{ height: 'min(60svh, 520px)' }} />}>
              <PetaTitik data={peta} dark={dark} pilih={pilih} onPilih={onPilih} />
            </Suspense>
            <p className="text-[12px] text-gray-700 dark:text-gray-300">Oranye pekat: tempat peta paling buta bagi orang yang tinggal dan bersekolah di sana. Titik biru: sensor yang ada. Lingkaran putus-putus bernomor: usulan sensor baru (belum ada alatnya), ketuk untuk rinciannya.</p>
            {titik && (
              <section className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900" aria-live="polite" data-kartu-titik>
                <p className="text-sm font-bold">{titik.peringkat}. {titik.nama} <span className="font-medium text-gray-700 dark:text-gray-300">({jenisKata(titik.jenis)})</span></p>
                <p className="mt-1 text-[13px] leading-snug">{kalimatTitik(titik)}</p>
                {kalimatPeran(titik) && <p className="mt-1 text-[12px] leading-snug text-gray-700 dark:text-gray-300">{kalimatPeran(titik)}</p>}
                <a className="mt-1 inline-block text-[12px] font-semibold text-sky-800 underline dark:text-sky-300" href={`https://www.openstreetmap.org/?mlat=${titik.lat}&mlon=${titik.lon}#map=18/${titik.lat}/${titik.lon}`} target="_blank" rel="noreferrer">Lihat lokasinya di OpenStreetMap</a>
              </section>
            )}
            <BarChart title={`${data.titik.length} titik pertama membuka ${formatAngka(data.kurva_manfaat_pct[data.kurva_manfaat_pct.length - 1] ?? 0, 1, 1)}% kabut kebutaan (kumulatif)`}
              bars={data.titik.map((t, k) => ({ label: `${t.peringkat}. ${t.nama}`, value: data.kurva_manfaat_pct[k], valueLabel: `${formatAngka(data.kurva_manfaat_pct[k], 1, 1)}%`, color: '#15803d' }))} max={100} />
            <ol className="space-y-1" aria-label="Daftar titik">
              {data.titik.map((t) => (
                <li key={t.peringkat}>
                  <button type="button" onClick={() => setPilih(t.peringkat)} aria-pressed={pilih === t.peringkat}
                    className={`min-h-11 w-full rounded-lg px-3 py-2 text-left text-[13px] ${pilih === t.peringkat ? 'bg-emerald-50 ring-1 ring-emerald-700 dark:bg-emerald-900/30' : 'bg-white dark:bg-gray-900'}`}>
                    <b>{t.peringkat}.</b> {t.nama} · +{formatAngka(t.dJ_marginal_pct, 1, 1)}%{t.jarak_sensor_terdekat_km != null ? ` · ${formatAngka(t.jarak_sensor_terdekat_km, 1, 1)} km dari sensor` : ''}
                  </button>
                </li>
              ))}
            </ol>
            <a href={unduh} download={`titik_sensor_${wil}.csv`} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-sky-800 px-4 text-[13px] font-semibold text-sky-900 dark:border-sky-300 dark:text-sky-200">
              <Download className="h-4 w-4" aria-hidden /> Unduh daftar (CSV)
            </a>
            <Rincian summary="Cara membaca dan cara menghitung">
              <div className="space-y-2 text-[13px] leading-snug">
                <p>Kebutaan sebuah tempat = berapa orang di sana (luas bangunan OpenStreetMap), ditambah bobot untuk sekolah dan faskes dalam 500 m, dikali kadar udara dan galat perkiraan per jam di tempat itu. Galat perkiraan dihitung dari jarak dan kemiripan sensor (kriging), lalu dikalibrasi dengan sensor yang disembunyikan.</p>
                <p>Titik dipilih satu per satu dari sekolah, faskes, kampus, dan kantor desa (paling dekat 50 m dari jalan utama, antar titik baru paling dekat 500 m). Nilainya: kabut yang terbuka, ditambah poin untuk penjaga asap kebakaran, jenis tempat yang belum punya sensor (strata), dan kedekatan dengan stasiun rujukan (kalibrasi). Dua titik pertama hasil cara ini bernilai {formatAngka(data.cek_dua_titik.greedy_total ?? data.cek_dua_titik.greedy_pct ?? 0, 2, 2)}, pencarian semua pasangan {formatAngka(data.cek_dua_titik.terbaik_lengkap_total ?? data.cek_dua_titik.terbaik_lengkap_pct ?? 0, 2, 2)}.{data.ketahanan?.kehilangan_kabut_terbesar_pct != null ? ` Bila satu sensor baru mati, paling banyak ${formatAngka(data.ketahanan.kehilangan_kabut_terbesar_pct, 1, 1)}% kabut kembali tertutup.` : ''}</p>
                <p>Peringkat peka terhadap cara menimbang: dengan bobot penduduk saja, {data.kepekaan.utama_vs_penduduk} dari {data.kepekaan.pembanding_n} titik teratas sama. Karena itu daftar ini usulan awal untuk dibahas bersama dinas dan sekolah, bukan keputusan akhir.</p>
                <p>Sumber: bangunan dan fasilitas OpenStreetMap (ODbL), sensor warga OpenAQ (AirGradient, CC BY 4.0), daftar prioritas Breeva. Galat per jam median {formatAngka(data.e_median, 1, 1)} µg/m³ sekarang.</p>
              </div>
            </Rincian>
            {nasional && nasional.length > 0 && (
              <section aria-label="Nasional" data-titik-nasional>
                <h2 className="text-sm font-bold">Nasional: kabupaten/kota yang paling butuh titik ukur pertama</h2>
                <ol className="mt-1 space-y-0.5 text-[13px]">
                  {nasional.map((k) => <li key={k.peringkat}><b>{k.peringkat}.</b> {k.nama}{k.provinsi ? `, ${k.provinsi}` : ''}: {k.alasan}</li>)}
                </ol>
              </section>
            )}
            {kota && kota.length > 0 && (
              <section aria-label="Sepuluh kota" data-titik-kota>
                <h2 className="text-sm font-bold">Sepuluh kota 2027: tiga titik sensor pertama</h2>
                <p className="mt-1 text-[12px] text-gray-700 dark:text-gray-300">
                  Grid penduduk 1 km (WorldPop 2025). Angka dalam kurung: berapa persen kebutaan kota itu berkurang oleh titik tersebut.
                  Indikatif: cara memilih titik belum lolos uji kami.
                </p>
                <div className="mt-1 overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-[12px]" data-tabel-kota>
                    <caption className="sr-only">Tiga titik sensor pertama untuk sepuluh kota 2027</caption>
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-gray-700">
                        <th scope="col" className="py-1 pr-2">Kota</th>
                        <th scope="col" className="py-1 pr-2">Sensor sekarang</th>
                        <th scope="col" className="py-1 pr-2">Titik 1</th>
                        <th scope="col" className="py-1 pr-2">Titik 2</th>
                        <th scope="col" className="py-1">Titik 3</th>
                      </tr>
                    </thead>
                    <tbody>
                      {kota.map((k) => (
                        <tr key={k.kota} className="border-b border-gray-100 align-top dark:border-gray-800">
                          <th scope="row" className="py-1 pr-2 font-semibold">{k.kota}</th>
                          <td className="py-1 pr-2">{k.sensor_ada ?? 0}</td>
                          {[0, 1, 2].map((j) => {
                            const t = k.titik[j];
                            return (
                              <td key={j} className="py-1 pr-2">
                                {t ? <a className="text-sky-800 underline dark:text-sky-300" href={`https://www.openstreetmap.org/?mlat=${t.lat}&mlon=${t.lon}#map=15/${t.lat}/${t.lon}`} target="_blank" rel="noreferrer" translate="no">{t.nama}</a> : '-'}
                                {t && ` (−${formatAngka(t.manfaat_pct, 1, 1)}%)`}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            <p className="text-[12px] text-gray-700 dark:text-gray-300">
              <Link to="/validasi" className="font-semibold text-sky-800 underline dark:text-sky-300">Cara kami menguji akurasi</Link> ·{' '}
              <Link to="/pemerintah" className="font-semibold text-sky-800 underline dark:text-sky-300">Halaman pemerintah daerah</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
