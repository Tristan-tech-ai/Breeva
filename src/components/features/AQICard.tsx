import { useEffect, useState } from 'react';
import { ChevronDown, Wind, Droplets, CloudSun, Activity, Info, ShieldCheck, Clock } from 'lucide-react';
import type { AirQualityData } from '../../types';
import { ispuRounded, pm25Category, sensitiveAdvice } from '../../lib/ispu';
import { useSettingsStore } from '../../stores/settingsStore';
import { FIELD_LAYER_SOURCE } from '../../lib/field/areaReading';
import { LATAR_LAYER_SOURCE } from '../../lib/nasional/bacaanLatar';
import { staleReadingNote } from '../../lib/field/status';
import { WAQI_NAME } from '../../lib/attribution';
import { barisSumber } from '../../lib/sumberKartu';

interface AQICardProps {
  data: AirQualityData;
  className?: string;
  /** Called when the card expands/collapses, so the parent can grow the bottom sheet. */
  onExpandChange?: (expanded: boolean) => void;
  /** M-U03: the reading is outside the pilot regions (a global model): say it is indicative */
  indikatif?: boolean;
}

type DetailLevel = 'glance' | 'detail' | 'expert';

export default function AQICard({ data, className = '', onExpandChange, indikatif = false }: AQICardProps) {
  const [level, setLevel] = useState<DetailLevel>('glance');
  // Index shown is ISPU (Permen LHK P.14/2020) from PM2.5, the usual critical parameter.
  const index = ispuRounded('pm25', data.pm25) ?? 0;
  const cat = pm25Category(data.pm25);
  const color = cat.color;
  const percentage = Math.min(index, 300) / 300;
  const sensitive = useSettingsStore((s) => s.health_sensitive);
  const personal = sensitive ? sensitiveAdvice(data.pm25) : null;
  // an old reading (e.g. offline for hours) says which hour it describes; the clock ticks each minute
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const stale = staleReadingNote(data.timestamp, now, data.utc_offset_h);

  const cycle = () => {
    setLevel((prev) => {
      const next: DetailLevel = prev === 'glance' ? 'detail' : prev === 'detail' ? 'expert' : 'glance';
      onExpandChange?.(next !== 'glance');
      return next;
    });
  };

  const expanded = level !== 'glance';

  return (
    <div
      onClick={cycle}
      className={`group relative cursor-pointer select-none overflow-hidden rounded-2xl border border-gray-200/70 bg-white/85 shadow-sm backdrop-blur-xl transition-shadow hover:shadow-md dark:border-gray-700/30 dark:bg-gray-900/80 ${className}`}
    >
      {/* Air-quality tint: a soft wash of the AQI color so the whole card "feels" the air. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full opacity-[0.18] blur-2xl"
        style={{ background: color }}
      />
      {/* Top accent line in the AQI color */}
      <div aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: color }} />

      {/* Glance: the disclosure button; its name is its visible text plus a hidden hint */}
      <div
        className="relative flex items-center gap-3.5 p-4"
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            cycle();
          }
        }}
      >
        <span className="sr-only">Kualitas udara:</span>
        {/* Circular gauge */}
        <div className="relative h-[60px] w-[60px] flex-shrink-0">
          <svg className="h-[60px] w-[60px] -rotate-90" viewBox="0 0 60 60" aria-hidden>
            <circle cx="30" cy="30" r="25" fill="none" strokeWidth="5.5" className="stroke-gray-100 dark:stroke-gray-800" />
            <circle
              cx="30"
              cy="30"
              r="25"
              fill="none"
              stroke={color}
              strokeWidth="5.5"
              strokeDasharray={`${percentage * 157} 157`}
              strokeLinecap="round"
              className="transition-all duration-700"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-base font-extrabold tabular-nums leading-none text-gray-900 dark:text-white">{index}</span>
            <span className="mt-0.5 text-[8px] font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">ISPU</span>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <Wind size={15} style={{ color }} strokeWidth={2.5} />
            <span className="text-[15px] font-bold leading-tight" style={{ color }}>
              {cat.name}
            </span>
            {/* T1-19: this is the median of the roads around the map centre, not the tapped road (the road card says "di ruas ini") */}
            {data.layer_source === FIELD_LAYER_SOURCE && <span className="text-[12px] font-medium text-gray-600 dark:text-gray-400">sekitar pusat peta</span>}
            {/* M-D06: the national kab/kota background names its kab/kota and its level, as /pantau does */}
            {data.layer_source === LATAR_LAYER_SOURCE && data.wilayah_nama && <span className="text-[12px] font-medium text-gray-600 dark:text-gray-400" data-latar-wilayah>{data.wilayah_nama}</span>}
            {data.layer_source === LATAR_LAYER_SOURCE && data.tingkat_latar && <span className={data.tingkat_latar === 'terukur' ? 'rounded-full bg-emerald-100 px-1.5 text-[11px] font-semibold text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200' : 'rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'} data-latar-tingkat>{data.tingkat_latar}</span>}
            {indikatif && data.layer_source !== LATAR_LAYER_SOURCE && <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">indikatif, model global</span>}
          </div>
          <p className="mt-0.5 text-[13px] leading-snug text-gray-600 dark:text-gray-400">{cat.advice}</p>
          {personal && (
            <p className="mt-1 text-[12px] font-medium leading-snug text-amber-700 dark:text-amber-400">{personal}</p>
          )}
          {stale ? (
            <p className="mt-1 text-[12px] font-semibold leading-snug text-amber-700 dark:text-amber-300">{stale}</p>
          ) : (
            // M-D55: source and data time without opening the card
            <p className="mt-1 text-[11px] leading-snug text-gray-600 dark:text-gray-400" data-sumber-kartu>{barisSumber(data.layer_source, data.timestamp, data.utc_offset_h)}</p>
          )}
        </div>

        <div className={`flex-shrink-0 text-gray-400 transition-transform duration-200 dark:text-gray-500${expanded ? ' rotate-180' : ''}`}>
          <ChevronDown size={18} strokeWidth={2.2} aria-hidden />
        </div>
        <span className="sr-only">Ketuk untuk {expanded ? 'tutup' : 'detail'}.</span>
      </div>

      {/* Detail / Expert */}
      {/* CSS fade instead of framer-motion: keeps vendor-motion off the route link's first load (X-W62) */}
      {expanded && (
          <div className="anim-buka overflow-hidden">
            <div className="border-t border-gray-100 px-4 pb-4 pt-3 dark:border-gray-800/50">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                Rincian polutan
              </p>
              <div className="grid grid-cols-3 gap-2">
                <PollutantCard label="PM2.5" value={data.pm25} unit="µg/m³" icon={<Droplets size={13} />} accent={color} />
                <PollutantCard label="PM10" value={data.pm10} unit="µg/m³" icon={<CloudSun size={13} />} accent={color} />
                <PollutantCard label="O₃" value={data.o3} unit="µg/m³" icon={<Wind size={13} />} accent={color} />
                {level === 'expert' && (
                  <>
                    <PollutantCard label="NO₂" value={data.no2} unit="µg/m³" icon={<Activity size={13} />} accent={color} />
                    <PollutantCard label="CO" value={data.co} unit="µg/m³" icon={<Activity size={13} />} accent={color} />
                    {data.so2 !== null && (
                      <PollutantCard label="SO₂" value={data.so2} unit="µg/m³" icon={<Activity size={13} />} accent={color} />
                    )}
                  </>
                )}
              </div>

              {/* Confidence + freshness pills (icon + text, design-system semantic colors) */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {data.confidence !== undefined && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      data.confidence >= 0.7
                        ? 'bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500'
                        : data.confidence >= 0.4
                          ? 'bg-warning-50 text-warning-600 dark:bg-warning-500/15 dark:text-warning-500'
                          : 'bg-danger-50 text-danger-600 dark:bg-danger-500/15 dark:text-danger-500'
                    }`}
                  >
                    <ShieldCheck size={11} strokeWidth={2.4} />
                    {data.confidence >= 0.7 ? 'Keyakinan tinggi' : data.confidence >= 0.4 ? 'Estimasi' : 'Kasar'}
                  </span>
                )}
                {data.timestamp && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                    <Clock size={11} strokeWidth={2.4} />
                    Diperbarui {new Date(data.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>

              {/* Source */}
              <div className="mt-2.5 flex items-center text-[10.5px] text-gray-400 dark:text-gray-500">
                <span className="inline-flex items-center gap-1">
                  <Info size={11} />
                  {data.layer_source === 3 ? `Sensor langsung (${WAQI_NAME} dan EPA asal)`
                    : data.layer_source === 2 ? 'Laporan warga'
                    : data.layer_source === 4 ? 'Prediksi ML'
                    : data.layer_source === FIELD_LAYER_SOURCE ? 'Medan Breeva: median ruas di sekitar titik tengah peta (model)'
                    : data.layer_source === LATAR_LAYER_SOURCE ? 'Udara latar kabupaten/kota (CAMS dikoreksi sensor warga terdekat), sama dengan halaman Pemantauan; tanpa asap jalan'
                    : data.layer_source === 0 ? 'Model atmosfer global (Open-Meteo), tanpa koreksi Breeva'
                    : 'Model Breeva (latar CAMS lewat Open-Meteo, dikoreksi sensor, + lalu lintas)'}
                </span>
              </div>

              <p className="mt-2.5 text-center text-[10.5px] font-medium text-gray-400 dark:text-gray-500">
                Ketuk untuk {level === 'detail' ? 'data mentah →' : 'tutup'}
              </p>
            </div>
          </div>
      )}
    </div>
  );
}

function PollutantCard({
  label,
  value,
  unit,
  icon,
  accent,
}: {
  label: string;
  value: number;
  unit: string;
  icon: React.ReactNode;
  accent: string;
}) {
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50/80 p-2.5 text-center dark:border-gray-800/60 dark:bg-gray-950/60">
      <div className="mb-1 flex items-center justify-center gap-1" style={{ color: accent }}>
        {icon}
        <p className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">{label}</p>
      </div>
      <p className="text-[15px] font-extrabold tabular-nums leading-none text-gray-900 dark:text-white">
        {value != null && Number.isFinite(value) ? value.toFixed(1) : '—'}
      </p>
      <p className="mt-0.5 text-[9.5px] text-gray-400 dark:text-gray-500">{unit}</p>
    </div>
  );
}
