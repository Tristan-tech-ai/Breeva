import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type { Coordinate } from '../types';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, Wind, Gauge, Route, ArrowRight, MapPin } from 'lucide-react';
import { Seo } from '../components/Seo';
import OpenAppLink from '../components/auth/OpenAppLink';
import { useMapStore } from '../stores/mapStore';
import { useIsDark } from '../stores/settingsStore';
import AQICard from '../components/features/AQICard';
import { CITY_BY_SLUG, CITIES } from '../lib/cities';
import { fieldBase } from '../lib/field/source';
import { kabKotaDiTitik, latarSini, muatIndeksKabKota, TINGKAT_NILAI, tingkatCatatan, type KabKota } from '../lib/nasional/kabkota';
import type { LatarFile } from '../lib/nasional/latar';
import { pm25Category } from '../lib/ispu';
import { kembali } from '../lib/kembali';
import { bacaanUntukKota, type BacaanKota } from '../lib/bacaanKota';

const LeafletMap = lazy(() => import('../components/map/LeafletMap'));

export default function CityAirPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const isDark = useIsDark();
  // The value card follows the map: field reading for the centre when the area has a field, else the API.
  const onViewChange = useCallback((c: Coordinate) => { void useMapStore.getState().fetchAreaReading(c); }, []);
  const city = slug ? CITY_BY_SLUG[slug] : undefined;
  // M-D09: only a reading that arrives after this city's page opened (the store may still hold the previous city's)
  const [bacaan, setBacaan] = useState<BacaanKota | null>(null);
  useEffect(() => {
    if (!slug) return;
    return useMapStore.subscribe((s, prev) => { if (s.currentAQI && s.currentAQI !== prev.currentAQI) setBacaan({ slug, data: s.currentAQI }); });
  }, [slug]);
  // N-143: the value card reads the same national background of the city's kab/kota as /pantau (measured or indicative)
  const [kab, setKab] = useState<KabKota | null>(null);
  const [latar, setLatar] = useState<LatarFile | null>(null);
  useEffect(() => {
    if (!city) return;
    let hidup = true;
    const b = fieldBase();
    void muatIndeksKabKota(b).then((all) => { if (hidup) setKab(kabKotaDiTitik(all, city.lat, city.lng)); }).catch(() => {});
    void fetch(`${b}/v/nasional/latar.json`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (hidup) setLatar(j as LatarFile | null); }).catch(() => {});
    return () => { hidup = false; };
  }, [city]);
  const l = kab ? latarSini(latar, kab.slug) : null;
  const kat = l?.v != null ? pm25Category(l.v) : null;

  useEffect(() => {
    if (!city) return;
    useMapStore.getState().setCenter({ lat: city.lat, lng: city.lng });
    useMapStore.getState().fetchAreaReading({ lat: city.lat, lng: city.lng });
  }, [city]);

  if (!city) return <Navigate to="/peta" replace />;

  const others = CITIES.filter((c) => c.slug !== city.slug);

  return (
    <div className="gradient-mesh-bg min-h-screen pb-16">
      <Seo
        title={`Kualitas Udara ${city.name} Hari Ini | Breeva`}
        description={city.perRoad
          ? `Asap kendaraan dan kualitas udara per ruas jalan di ${city.area ?? city.name}, dihitung ulang tiap jam. ${city.blurb} Rute jalan kaki dengan asap paling sedikit — gratis di Breeva.`
          : `Kualitas udara ${city.name}, ${city.region}, per jam. ${city.blurb} Peta per ruas jalan baru tersedia di Badung–Denpasar dan Kota Bogor — gratis di Breeva.`}
        path={`/udara/${city.slug}`}
      />

      {/* Header */}
      <div className="sticky top-0 z-30 glass-nav px-4 py-3 flex items-center gap-2 safe-area-top">
        <button onClick={() => kembali(navigate, '/peta')} aria-label="Kembali" className="text-gray-600 dark:text-gray-300 p-1 -ml-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition">
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-base font-semibold text-gray-900 dark:text-white">Udara {city.name}</h1>
        <OpenAppLink className="ml-auto text-xs font-semibold px-3 py-1.5 rounded-full gradient-primary text-white shadow-sm">Buka aplikasi</OpenAppLink>
      </div>

      <div className="max-w-3xl mx-auto px-4 pt-4 space-y-5">
        {/* Hero copy (real, crawlable) */}
        <header>
          <p className="text-[10px] uppercase tracking-[0.18em] font-bold text-primary-600 dark:text-primary-400">{city.region}</p>
          <h2 className="mt-1.5 text-2xl font-extrabold text-gray-900 dark:text-white leading-snug">
            Kualitas udara {city.name} hari ini
          </h2>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
            {city.blurb}{' '}
            {city.perRoad
              ? <>Breeva menghitung ulang asap kendaraan dan kualitas udara untuk <b>tiap ruas jalan</b> di {city.area ?? city.name} setiap jam, lalu mencarikan rute jalan kaki dengan asap paling sedikit, dihitung di ponselmu. Geser peta untuk melihat warna per jalan; bebas dipakai tanpa akun.</>
              : <>Untuk {city.name}, Breeva saat ini menampilkan kualitas udara kota per jam (kartu di bawah peta). Peta per ruas jalan dan rute di ponsel baru tersedia di Badung–Denpasar dan Kota Bogor; kota lain menyusul bertahap begitu punya titik ukur. Bebas dipakai tanpa akun.</>}
          </p>
        </header>

        {/* Live map centered on the city */}
        <div className="relative rounded-3xl overflow-hidden border border-gray-200 dark:border-gray-700/40 shadow-lg" style={{ height: 'min(54vh, 440px)' }}>
          <Suspense fallback={<div className="absolute inset-0 bg-gray-100 dark:bg-gray-900 animate-pulse" />}>
            <LeafletMap className="absolute inset-0" isDarkMode={isDark} showAQIOverlay showAQIStations showPOIs={false} mapStyle="voyager" onViewChange={onViewChange} />
          </Suspense>
        </div>
        {/* Below the map so the map's data attribution stays visible */}
        {/* M-F23: a city with the per-road field shows the field's area reading (the number of /peta and Beranda) */}
        {!city.perRoad && kab && l?.v != null ? (
          <Link to={`/pantau/${kab.slug}`} className="glass-card block p-4" data-latar-kota>
            <p className="text-xs text-gray-500 dark:text-gray-400">Udara latar {kab.nama}, jam ini</p>
            <p className="mt-1 text-2xl font-extrabold text-gray-900 dark:text-white">{Math.round(l.v).toLocaleString('id-ID')} <span className="text-sm font-semibold">µg/m³ PM2,5</span>{kat && <span className="ml-2 text-sm font-semibold" style={{ color: kat.color }}>{kat.name}</span>}</p>
            <p className="mt-1 text-xs text-gray-600 dark:text-gray-300"><b>{TINGKAT_NILAI[l.t]}</b> · {tingkatCatatan(l.t, l.s)} · sama dengan halaman Pemantauan</p>
          </Link>
        ) : (() => { const d = bacaanUntukKota(bacaan, slug, { lat: city.lat, lng: city.lng }); return d && <AQICard data={d} />; })()}

        {/* Quick facts */}
        <div className="grid grid-cols-3 gap-3">
          {(city.perRoad
            ? [
              { Icon: Wind, label: 'Asap kendaraan per jalan', val: 'Tiap jam' },
              { Icon: Route, label: 'Rute', val: 'Di ponsel' },
              { Icon: Gauge, label: 'Akun', val: 'Tidak perlu' },
            ]
            : [
              { Icon: Wind, label: 'Kualitas udara kota', val: 'Tiap jam' },
              { Icon: Route, label: 'Peta per ruas jalan', val: 'Menyusul' },
              { Icon: Gauge, label: 'Akun', val: 'Tidak perlu' },
            ]).map((f) => (
            <div key={f.label} className="glass-card p-3 text-center">
              <f.Icon className="w-4 h-4 text-primary-500 mx-auto mb-1" />
              <p className="text-sm font-bold text-gray-900 dark:text-white">{f.val}</p>
              <p className="text-[10px] text-gray-400 dark:text-gray-500">{f.label}</p>
            </div>
          ))}
        </div>

        {/* CTA */}
        <section className="grid sm:grid-cols-2 gap-3">
          <Link to="/paparan" className="glass-card p-4 flex items-center gap-3 hover:ring-1 hover:ring-primary-400/40 transition">
            <Gauge className="w-5 h-5 text-primary-500 shrink-0" />
            <span className="flex-1"><span className="block text-sm font-semibold text-gray-900 dark:text-white">Kalkulator Paparan</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">Hitung dosis PM2.5 yang kamu hirup</span></span>
            <ArrowRight className="w-4 h-4 text-gray-400" />
          </Link>
          <Link to="/peta" className="glass-card p-4 flex items-center gap-3 hover:ring-1 hover:ring-primary-400/40 transition">
            <MapPin className="w-5 h-5 text-primary-500 shrink-0" />
            <span className="flex-1"><span className="block text-sm font-semibold text-gray-900 dark:text-white">Peta udara langsung</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">Per ruas jalan: Badung–Denpasar dan Kota Bogor</span></span>
            <ArrowRight className="w-4 h-4 text-gray-400" />
          </Link>
        </section>

        {/* Other cities — internal links */}
        <section>
          <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-3">Kota lain</h3>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {others.map((c) => (
              <Link key={c.slug} to={`/udara/${c.slug}`} className="glass-card px-3 py-2.5 text-center hover:ring-1 hover:ring-primary-400/40 transition">
                <span className="block text-sm font-semibold text-gray-900 dark:text-white">{c.name}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
