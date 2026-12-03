import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { Seo } from '../components/Seo';
import { FIELD_REGIONS, fieldBase } from '../lib/field/source';
import { runDate, runsStrip, runsSummary, runsText, type HourState, type RunsFile } from '../lib/field/runsRecent';
import { sensorSeries, type RecentFile } from '../lib/field/validationRecent';
import LineChart from '../components/viz/LineChart';
import Rincian from '../components/viz/Rincian';
import DataNasional from '../components/status/DataNasional';

const WARNA: Record<HourState, string> = { ok: 'bg-teal-600', gagal: 'bg-red-600', hilang: 'bg-amber-400', sebelum: 'bg-gray-200 dark:bg-gray-700' };
const ARTI: Record<HourState, string> = { ok: 'terbit', gagal: 'gagal', hilang: 'tidak ada', sebelum: 'sebelum pencatatan' };

/** N-07: one block per hour of the last 24, coloured by what happened to that run. */
function HourStrip({ f }: { f: RunsFile | null }) {
  const strip = runsStrip(f);
  if (!strip) return null;
  const jam = (run: string) => runDate(run).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="mt-2" data-strip>
      <div className="flex gap-[2px]" role="img" aria-label={`24 jam terakhir: ${strip.filter((x) => x.state === 'ok').length} terbit, ${strip.filter((x) => x.state === 'gagal').length} gagal, ${strip.filter((x) => x.state === 'hilang').length} tidak ada`}>
        {strip.map((x) => <span key={x.run} title={`${jam(x.run)}: ${ARTI[x.state]}`} className={`h-4 flex-1 rounded-[3px] ${WARNA[x.state]}`} />)}
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] text-gray-500 dark:text-gray-400"><span>{jam(strip[0].run)}</span><span>jam peta terbit, 24 jam terakhir</span><span>{jam(strip[strip.length - 1].run)}</span></div>
    </div>
  );
}
import { FRESH_MINUTES, manifestStatus, statusText, type FieldStatus } from '../lib/field/status';
import { estimateDownload, estimateText, readSaved, saveRegionOffline, savedText } from '../lib/pwa/offlineRegion';
import { keadaanSw, pesanSiapLuring } from '../lib/pwa/siapLuring';
import { capVersi } from '../lib/versi';

type Saving = { state: 'saving'; done: number; total: number } | { state: 'done'; bytes: number; files: number; run: string; at: string } | { state: 'error'; error: string };

/** Public status of the hourly field: run, age and data source of each region, read from the same manifests the map reads. */
export default function StatusPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<Record<string, FieldStatus | null>>({});
  // the builder's last day per region (F2-23): hours published, failed or missing
  const [runs, setRuns] = useState<Record<string, RunsFile | null>>({});
  // saving a region for the offline demo (F2-15): pressed by the user, never automatic
  const [saving, setSaving] = useState<Record<string, Saving>>({});
  // M-D33: the saved region works offline only once the service worker controls this page
  const [sw, setSw] = useState(() => keadaanSw());
  useEffect(() => {
    const c = navigator.serviceWorker;
    if (!c) return;
    const segar = () => setSw(keadaanSw());
    c.addEventListener('controllerchange', segar);
    void c.ready.then(segar).catch(() => undefined);
    return () => c.removeEventListener('controllerchange', segar);
  }, []);
  const pesanSw = pesanSiapLuring(sw);
  const save = (r: (typeof FIELD_REGIONS)[number]) => {
    setSaving((p) => ({ ...p, [r.name]: { state: 'saving', done: 0, total: 0 } }));
    saveRegionOffline(fieldBase(), { name: r.name, geometry: r.geometry }, {
      onProgress: (done, total) => setSaving((p) => ({ ...p, [r.name]: { state: 'saving', done, total } })),
    })
      .then((res) => setSaving((p) => ({ ...p, [r.name]: { state: 'done', ...res, at: new Date().toISOString() } })))
      .catch((e: Error) => setSaving((p) => ({ ...p, [r.name]: { state: 'error', error: e.message } })));
  };

  // what saving would download (X-W12): HEAD requests only, after the page's own requests
  const [estimates, setEstimates] = useState<Record<string, { sent: number; known: number } | null>>({});
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      for (const r of FIELD_REGIONS) {
        estimateDownload(fieldBase(), { name: r.name, geometry: r.geometry })
          .then((e) => alive && setEstimates((p) => ({ ...p, [r.name]: e })))
          .catch(() => alive && setEstimates((p) => ({ ...p, [r.name]: null })));
      }
    }, 1500);
    return () => { alive = false; clearTimeout(t); };
  }, []);

  // what is already saved for offline, read from the caches (F2-16), so the presenter can check before switching Wi-Fi off
  useEffect(() => {
    let alive = true;
    for (const r of FIELD_REGIONS) {
      readSaved(fieldBase(), { name: r.name, geometry: r.geometry })
        .then((info) => { if (alive && info) setSaving((p) => (p[r.name] ? p : { ...p, [r.name]: { state: 'done', ...info } })); });
    }
    return () => { alive = false; };
  }, []);

  const [recent, setRecent] = useState<RecentFile | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`${fieldBase()}/v/badung_denpasar/validation_recent.json`, { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null)).then((f: RecentFile | null) => alive && setRecent(f)).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () => {
      for (const r of FIELD_REGIONS) {
        fetch(`${fieldBase()}/v/${r.name}/manifest.json`, { cache: 'no-cache' })
          .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
          .then((m) => alive && setRows((p) => ({ ...p, [r.name]: manifestStatus(m, new Date()) })))
          .catch((e: Error) => alive && setRows((p) => ({ ...p, [r.name]: { ok: false, error: e.message } })));
        fetch(`${fieldBase()}/v/${r.name}/runs_recent.json`, { cache: 'no-cache' })
          .then((res) => (res.ok ? res.json() : null))
          .then((f: RunsFile | null) => alive && setRuns((p) => ({ ...p, [r.name]: f })))
          .catch(() => alive && setRuns((p) => ({ ...p, [r.name]: null })));
      }
    };
    load();
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 pb-16">
      <Seo title="Status data — Breeva" description="Kapan peta polusi udara Breeva terakhir dihitung, per wilayah." path="/status" />
      <header className="sticky top-0 z-10 bg-white/90 dark:bg-gray-900/90 backdrop-blur border-b border-gray-200 dark:border-gray-800">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center gap-3">
          <button onClick={() => navigate(-1)} aria-label="Kembali" className="p-1.5 -ml-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className="text-base font-semibold">Status data</h1>
        </div>
      </header>
      <div className="max-w-3xl mx-auto px-4 pt-5 space-y-4">
        <p className="text-sm leading-relaxed">
          Peta dihitung ulang setiap jam di cloud (menit ke-20) tanpa komputer rumah. Data disebut segar bila dihitung kurang
          dari {FRESH_MINUTES} menit lalu.
        </p>
        <Rincian summary="Untuk peragaan tanpa internet">
          <p>
            Tekan "Simpan … untuk tanpa internet" sekali sambil online (perkiraan unduhannya tertulis di bawah tiap tombol).
            Angkanya tetap jam yang tersimpan.
          </p>
        </Rincian>
        <ul className="space-y-2">
          {FIELD_REGIONS.map((r) => {
            const s = rows[r.name];
            return (
              <li key={r.name} className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3">
                <div className="flex items-center gap-2">
                  <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${!s ? 'bg-gray-300' : s.ok ? 'bg-teal-600' : 'bg-amber-500'}`} />
                  <span className="text-sm font-semibold">{r.label}</span>
                  {s?.run && <span className="ml-auto text-[11px] tabular-nums text-gray-500 dark:text-gray-400">run {s.run}</span>}
                </div>
                <p className="mt-1 text-[13px] text-gray-700 dark:text-gray-300">{s ? statusText(s) : 'Memuat…'}</p>
                {s?.computed_at && (
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    {new Date(s.computed_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                  </p>
                )}
                {(() => {
                  const rs = runsSummary(runs[r.name] ?? null);
                  if (!rs) return null;
                  const fmt = (d: Date) => d.toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
                  return (
                    <>
                      <HourStrip f={runs[r.name] ?? null} />
                      <p className={`mt-1 text-[12px] ${rs.ok === rs.hours ? 'text-gray-600 dark:text-gray-400' : 'text-amber-800 dark:text-amber-300'}`}>{runsText(rs, fmt)}</p>
                    </>
                  );
                })()}
                {(() => {
                  const sv = saving[r.name];
                  if (sv?.state === 'saving') return <p className="mt-2 text-[12px] text-gray-600 dark:text-gray-300" aria-live="polite">Menyimpan… {sv.total ? `${sv.done} dari ${sv.total} berkas` : ''}</p>;
                  if (sv?.state === 'done') return (
                    <div className="mt-2" aria-live="polite">
                      <p className="text-[12px] text-teal-800 dark:text-teal-300">
                        {savedText(sv, new Date(sv.at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }))} {pesanSw ? '' : `Peta, peta dasar, tempat, dan rute ${r.label} jalan tanpa internet dengan angka jam itu.`}
                      </p>
                      {pesanSw && (
                        <p className="mt-1 text-[12px] font-semibold text-amber-800 dark:text-amber-300" data-belum-siap-luring>
                          {pesanSw}{' '}
                          {sw.adaSw && <button onClick={() => window.location.reload()} className="min-h-8 rounded-full px-2 underline underline-offset-2">Muat ulang</button>}
                        </p>
                      )}
                      <button onClick={() => save(r)} className="mt-1 min-h-8 rounded-full px-2 text-[12px] font-semibold text-teal-800 dark:text-teal-200 underline underline-offset-2">Simpan ulang (angka jam terbaru)</button>
                    </div>
                  );
                  return (
                    <>
                      <button onClick={() => save(r)} className="mt-2 min-h-8 rounded-full border border-teal-700 px-3 py-1 text-[12px] font-semibold text-teal-800 dark:text-teal-200">
                        Simpan {r.label} untuk tanpa internet
                      </button>
                      {estimateText(estimates[r.name]) && <p className="mt-1 text-[12px] text-gray-600 dark:text-gray-400">{estimateText(estimates[r.name])}</p>}
                      {sv?.state === 'error' && <p className="mt-1 text-[12px] text-red-700 dark:text-red-300">Gagal menyimpan: {sv.error}</p>}
                    </>
                  );
                })()}
              </li>
            );
          })}
        </ul>
        {(() => {
          const last = runsSummary(runs.badung_denpasar ?? null)?.last;
          const vals = last && recent ? sensorSeries(recent, last) : null;
          return vals && vals.some((v) => v != null) ? (
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3" data-sensor-jam>
              <LineChart title="Sensor warga yang dipakai tiap jam (Badung–Denpasar)" series={[{ name: 'sensor', values: vals, color: '#0f766e' }]} min={0}
                xLabels={['24 jam lalu', 'jam ini']} />
              <p className="text-[11px] text-gray-500 dark:text-gray-400">Kota Bogor belum punya sensor warga yang aktif; nilainya indikatif.</p>
            </div>
          ) : null;
        })()}
        <DataNasional base={fieldBase()} />
        <p className="text-[11px] text-gray-500 dark:text-gray-400" data-versi>Versi aplikasi: {capVersi()}</p>
        <Rincian summary="Sumber data">
        <p className="text-[11px] text-gray-500 dark:text-gray-400">
          Sumber: sensor warga OpenAQ (Badung–Denpasar), jarak pandang bandara, latar CAMS lewat Open-Meteo, dan asap kendaraan
          dari semua jalan dalam 500 m dengan rumus sebaran dari panduan EPA (CALINE-3, ISC3, AERMOD). Kota Bogor belum punya
          titik ukur, jadi nilainya indikatif.
        </p>
        </Rincian>
      </div>
    </div>
  );
}
