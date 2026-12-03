import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Map, Satellite, Mountain, Wind, Store,
  TreePine, Activity, Clock, Radio, ShieldCheck, Radar, Flame, MapPin,
} from 'lucide-react';
import { ispuRingkas } from '../../lib/ispu';
import type { AirQualityData, PollutantType, RoadDisplayMode } from '../../types';
import { bisaPolutan, type Tersedia } from '../../lib/field/tersedia';
import type { RoadLayerMeta } from './RoadPollutionLayer';
import { POLLUTANT_OPTIONS, getColorStops } from './RoadPollutionLayer';
import TrafficLegend from './TrafficLegend';
import HargaLegend from './HargaLegend';

interface MapLayersSheetProps {
  isOpen: boolean;
  onClose: () => void;
  mapStyle: 'voyager' | 'osm' | 'satellite';
  onMapStyleChange: (style: 'voyager' | 'osm' | 'satellite') => void;
  showAQIOverlay: boolean;
  onAQIOverlayToggle: () => void;
  showAQIStations: boolean;
  onAQIStationsToggle: () => void;
  /** M-U07 */
  showTitikApi?: boolean;
  onTitikApiToggle?: () => void;
  showTitikSensor?: boolean;
  onTitikSensorToggle?: () => void;
  showPOIs: boolean;
  onPOIsToggle: () => void;
  /** M-F138: wind arrows (replaces the green-space highlight) */
  showAngin: boolean;
  onAnginToggle: () => void;
  currentAQI?: AirQualityData | null;
  pollutant?: PollutantType;
  onPollutantChange?: (p: PollutantType) => void;
  forecastHour?: number;
  onForecastHourChange?: (h: number) => void;
  /** M-U08: the forecast hours the field computed (static field); when given, chips replace the 0-24 slider */
  forecastOptions?: Array<{ ahead: number; label: string }>;
  roadDisplayMode?: RoadDisplayMode;
  /** M-U12: what the map can draw where it is (lib/field/tersedia); other choices are disabled with the reason shown */
  tersedia?: Tersedia;
  onRoadDisplayModeChange?: (m: RoadDisplayMode) => void;
  roadLayerMeta?: RoadLayerMeta | null;
}

const mapTypes: { id: 'voyager' | 'osm' | 'satellite'; label: string; icon: typeof Map; preview: string }[] = [
  {
    id: 'voyager',
    label: 'Bawaan',
    icon: Map,
    preview: 'linear-gradient(135deg, #d4ecd4 0%, #e8f5e9 30%, #f1f8e9 60%, #fff 100%)',
  },
  {
    id: 'satellite',
    label: 'Satelit',
    icon: Satellite,
    preview: 'linear-gradient(135deg, #1a3a2a 0%, #2d5a3d 40%, #1a4a2a 100%)',
  },
  {
    id: 'osm',
    label: 'Medan',
    icon: Mountain,
    preview: 'linear-gradient(135deg, #c8e6c9 0%, #a5d6a7 30%, #dce775 60%, #e8d5b7 100%)',
  },
];

/** Wall-clock time `hours` from now, for the forecast slider label. */
function clockIn(hours: number): string {
  return new Date(Date.now() + hours * 3600000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function MapLayersSheet({
  isOpen,
  onClose,
  mapStyle,
  onMapStyleChange,
  showAQIOverlay,
  onAQIOverlayToggle,
  showAQIStations,
  onAQIStationsToggle,
  showTitikApi = false,
  onTitikApiToggle,
  showTitikSensor = false,
  onTitikSensorToggle,
  showPOIs,
  onPOIsToggle,
  showAngin,
  onAnginToggle,
  currentAQI,
  pollutant = 'aqi',
  onPollutantChange,
  forecastHour = 0,
  onForecastHourChange,
  forecastOptions,
  roadDisplayMode = 'total',
  onRoadDisplayModeChange,
  tersedia,
  roadLayerMeta,
}: MapLayersSheetProps) {
  const activePollutant = POLLUTANT_OPTIONS.find((o) => o.id === pollutant) || POLLUTANT_OPTIONS[0];
  const colorStops = getColorStops(pollutant);
  // M-F116: Esc closes the sheet (laptop and keyboard users; the X and the backdrop already do)
  useEffect(() => {
    if (!isOpen) return;
    const tombol = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', tombol);
    return () => window.removeEventListener('keydown', tombol);
  }, [isOpen, onClose]);

  // Build CSS gradient from color stops
  const gradient = colorStops
    .map((s, i) => `${s.c} ${Math.round((i / (colorStops.length - 1)) * 100)}%`)
    .join(', ');

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
            onClick={onClose}
          />

          {/* Sheet */}
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            className="fixed bottom-0 left-0 right-0 md:left-1/2 md:-translate-x-1/2 md:w-full md:max-w-md md:bottom-24 z-50 bg-white dark:bg-gray-900 rounded-t-3xl md:rounded-3xl shadow-[0_-10px_40px_-15px_rgba(0,0,0,0.15)] dark:shadow-[0_-10px_40px_-5px_rgba(0,0,0,0.5)] md:shadow-2xl md:border border-gray-100 dark:border-gray-800 max-h-[80vh] overflow-hidden flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 pt-5 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-primary-50 dark:bg-primary-900/30 flex items-center justify-center">
                  <TreePine className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                </div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">Lapisan peta</h2>
              </div>
              <button aria-label="Tutup"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto overscroll-contain pb-6">
              {/* Map Type section */}
            <div className="px-5 pb-4">
              <p className="text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-3">
                Jenis peta
              </p>
              <div className="grid grid-cols-3 gap-3">
                {mapTypes.map((type) => {
                  const isActive = mapStyle === type.id;
                  const Icon = type.icon;
                  return (
                    <button
                      key={type.id}
                      onClick={() => onMapStyleChange(type.id)}
                      className={`
                        flex flex-col items-center gap-2 p-3 rounded-2xl border-2 transition-all
                        ${isActive
                          ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-900/20 shadow-sm'
                          : 'border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700'
                        }
                      `}
                    >
                      <div
                        className="w-16 h-16 rounded-xl overflow-hidden flex items-center justify-center"
                        style={{ background: type.preview }}
                      >
                        <Icon
                          className={`w-6 h-6 ${
                            type.id === 'satellite'
                              ? 'text-green-100'
                              : 'text-primary-600/60'
                          }`}
                          strokeWidth={1.5}
                        />
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          isActive
                            ? 'text-primary-700 dark:text-primary-400'
                            : 'text-gray-600 dark:text-gray-400'
                        }`}
                      >
                        {type.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Divider */}
            <div className="mx-5 h-px bg-gray-100 dark:bg-gray-800" />

            {/* Map Details section */}
            <div className="px-5 pt-4 pb-4">
              <p className="text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-3">
                Isi peta
              </p>
              <div className="grid grid-cols-2 gap-2">
                {/* Places toggle */}
                <button
                  onClick={onPOIsToggle}
                  className={`
                    flex flex-col items-start gap-2 p-3.5 rounded-2xl border-2 transition-all text-left
                    ${showPOIs
                      ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-900/20'
                      : 'border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700'
                    }
                  `}
                >
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                    style={{ backgroundColor: showPOIs ? '#16a34a18' : undefined }}>
                    <Store className="w-4.5 h-4.5" style={{ color: showPOIs ? '#16a34a' : '#9ca3af' }} />
                  </div>
                  <div>
                    <p className={`text-sm font-semibold ${showPOIs ? 'text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400'}`}>
                      Tempat
                    </p>
                    <p className="text-[10px] text-gray-600 dark:text-gray-400 mt-0.5 leading-tight">
                      Kafe, taman, dan merchant
                    </p>
                  </div>
                </button>

                {/* Road Pollution toggle */}
                <button
                  onClick={onAQIOverlayToggle}
                  className={`
                    flex flex-col items-start gap-2 p-3.5 rounded-2xl border-2 transition-all text-left
                    ${showAQIOverlay
                      ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-900/20'
                      : 'border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700'
                    }
                  `}
                >
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                    style={{ backgroundColor: showAQIOverlay ? '#0ea5e918' : undefined }}>
                    <Activity className="w-4.5 h-4.5" style={{ color: showAQIOverlay ? '#0ea5e9' : '#9ca3af' }} />
                  </div>
                  <div>
                    <p className={`text-sm font-semibold ${showAQIOverlay ? 'text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400'}`}>
                      Polusi jalan
                    </p>
                    <p className="text-[10px] text-gray-600 dark:text-gray-400 mt-0.5 leading-tight">
                      {currentAQI && ispuRingkas(currentAQI.pm25) ? `ISPU ${ispuRingkas(currentAQI.pm25)!.nilai} · ${ispuRingkas(currentAQI.pm25)!.kategori}` : 'Udara per ruas jalan'}
                    </p>
                  </div>
                </button>

                {/* T12-108 (Tristan 3 Dec): station dots only, no AQI number (AQIStationLayer) */}
                <button
                  onClick={onAQIStationsToggle}
                  className={`
                    flex flex-col items-start gap-2 p-3.5 rounded-2xl border-2 transition-all text-left
                    ${showAQIStations
                      ? 'border-violet-500 bg-violet-50/50 dark:bg-violet-900/20'
                      : 'border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700'
                    }
                  `}
                >
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                    style={{ backgroundColor: showAQIStations ? '#8b5cf618' : undefined }}>
                    <Radar className="w-4.5 h-4.5" style={{ color: showAQIStations ? '#8b5cf6' : '#9ca3af' }} />
                  </div>
                  <div>
                    <p className={`text-sm font-semibold ${showAQIStations ? 'text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400'}`}>
                      Stasiun pemantau
                    </p>
                    <p className="text-[10px] text-gray-600 dark:text-gray-400 mt-0.5 leading-tight">
                      Titik stasiun resmi di seluruh peta, tanpa angka
                    </p>
                  </div>
                </button>

                {/* M-F138 (Tristan 1 Des): wind direction replaces the green-space highlight */}
                <button
                  onClick={onAnginToggle}
                  aria-pressed={showAngin}
                  className={`
                    flex flex-col items-start gap-2 p-3.5 rounded-2xl border-2 transition-all text-left
                    ${showAngin
                      ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-900/20'
                      : 'border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700'
                    }
                  `}
                >
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                    style={{ backgroundColor: showAngin ? '#0369a118' : undefined }}>
                    <Wind className="w-4.5 h-4.5" style={{ color: showAngin ? '#0369a1' : '#9ca3af' }} />
                  </div>
                  <div>
                    <p className={`text-sm font-semibold ${showAngin ? 'text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400'}`}>
                      Arah angin
                    </p>
                    <p className="text-[10px] text-gray-600 dark:text-gray-400 mt-0.5 leading-tight">
                      Aliran angin jam ini (prakiraan)
                    </p>
                  </div>
                </button>

                {/* M-U07: fires of the last 24 hours */}
                <button
                  onClick={onTitikApiToggle}
                  aria-pressed={showTitikApi}
                  className={`flex flex-col items-start gap-2 p-3.5 rounded-2xl border-2 transition-all text-left ${showTitikApi ? 'border-red-500 bg-red-50/50 dark:bg-red-900/20' : 'border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700'}`}
                >
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ backgroundColor: showTitikApi ? '#dc262618' : undefined }}>
                    <Flame className="w-4.5 h-4.5" style={{ color: showTitikApi ? '#dc2626' : '#9ca3af' }} />
                  </div>
                  <div>
                    <p className={`text-sm font-semibold ${showTitikApi ? 'text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400'}`}>Titik api</p>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5 leading-tight">Satelit NASA, 24 jam terakhir</p>
                  </div>
                </button>

                {/* M-U07: next sensor points */}
                <button
                  onClick={onTitikSensorToggle}
                  aria-pressed={showTitikSensor}
                  className={`flex flex-col items-start gap-2 p-3.5 rounded-2xl border-2 transition-all text-left ${showTitikSensor ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-900/20' : 'border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700'}`}
                >
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ backgroundColor: showTitikSensor ? '#15803d18' : undefined }}>
                    <MapPin className="w-4.5 h-4.5" style={{ color: showTitikSensor ? '#15803d' : '#9ca3af' }} />
                  </div>
                  <div>
                    <p className={`text-sm font-semibold ${showTitikSensor ? 'text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400'}`}>Area buta sensor</p>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5 leading-tight">Di mana peta belum punya alat ukur, dan usulan sensor baru</p>
                  </div>
                </button>
              </div>
            </div>

            {/* ── Road Pollution Panel (eLichens-style) ── */}
            <AnimatePresence>
              {showAQIOverlay && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className="overflow-hidden"
                >
                  <div className="mx-5 mb-5 rounded-2xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800 overflow-hidden">
                    {/* Mode header: Concentration vs AQI (eLichens-style) */}
                    <div className="flex items-center gap-2 px-4 pt-3 pb-1.5">
                      <span className={`text-[10px] font-bold uppercase tracking-wider ${
                        pollutant === 'aqi'
                          ? 'text-gray-600 dark:text-gray-400'
                          : 'text-sky-700 dark:text-sky-400'
                      }`}>
                        {pollutant === 'aqi' ? 'Indeks kualitas udara' : 'Konsentrasi'}
                      </span>
                      <span className="text-[9px] text-gray-300 dark:text-gray-600">•</span>
                      <span className="text-[10px] text-gray-600 dark:text-gray-400">
                        {pollutant === 'aqi' ? 'Indeks gabungan (0-500)' : `${activePollutant.label} dalam ${activePollutant.unit}`}
                      </span>
                    </div>

                    {/* Pollutant tabs */}
                    <div className="flex border-b border-gray-200 dark:border-gray-700">
                      {POLLUTANT_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          onClick={() => onPollutantChange?.(opt.id)}
                          disabled={!!tersedia && !bisaPolutan(tersedia, opt.id, roadDisplayMode)}
                          className={`
                            flex-1 py-2.5 text-center text-xs font-bold uppercase tracking-wider transition-all relative disabled:opacity-40 disabled:cursor-not-allowed
                            ${pollutant === opt.id
                              ? 'text-sky-700 dark:text-sky-400'
                              : 'text-gray-600 dark:text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'
                            }
                          `}
                        >
                          {opt.label}
                          {pollutant === opt.id && (
                            <motion.div
                              layoutId="pollutant-indicator"
                              className="absolute bottom-0 left-2 right-2 h-0.5 bg-sky-500 rounded-full"
                            />
                          )}
                        </button>
                      ))}
                    </div>

                    {/* Display mode toggle: absolute level, the traffic part on a fixed scale, or harga hirup */}
                      <div className="flex items-center gap-2 px-4 pt-3 pb-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400 mr-1">
                          Tampilan
                        </span>
                        <button
                          onClick={() => onRoadDisplayModeChange?.('total')}
                          disabled={!!tersedia && !tersedia.mode.has('total')}
                          className={`
                            px-2.5 py-1 text-[10px] font-bold rounded-md transition-all disabled:opacity-40 disabled:cursor-not-allowed
                            ${roadDisplayMode === 'total'
                              ? 'bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 ring-1 ring-sky-300 dark:ring-sky-700'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                            }
                          `}
                          title="Konsentrasi mutlak dibanding batas EPA/WHO"
                        >
                          Total
                        </button>
                        <button
                          onClick={() => onRoadDisplayModeChange?.('traffic')}
                          disabled={!!tersedia && !tersedia.mode.has('traffic')}
                          className={`
                            px-2.5 py-1 text-[10px] font-bold rounded-md transition-all disabled:opacity-40 disabled:cursor-not-allowed
                            ${roadDisplayMode === 'traffic'
                              ? 'bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300 ring-1 ring-violet-300 dark:ring-violet-700'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                            }
                          `}
                          title="Gas buang dan jelaga kendaraan di ruas ini dan sekitarnya, skala tetap µg/m³"
                        >
                          Asap kendaraan
                        </button>
                        <button
                          onClick={() => onRoadDisplayModeChange?.('harga')}
                          disabled={!!tersedia && !tersedia.mode.has('harga')}
                          className={`
                            px-2.5 py-1 text-[10px] font-bold rounded-md transition-all disabled:opacity-40 disabled:cursor-not-allowed
                            ${roadDisplayMode === 'harga'
                              ? 'bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 ring-1 ring-teal-300 dark:ring-teal-700'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                            }
                          `}
                          title="Seberapa banyak orang menghirup gas buang ruas ini (bangunan, sekolah, faskes dalam 500 m)"
                        >
                          Harga hirup
                        </button>
                        <span className="ml-auto text-[9px] text-gray-600 dark:text-gray-400">
                          {roadDisplayMode === 'traffic' ? 'Perbandingan antar-jalan' : roadDisplayMode === 'harga' ? 'Siapa yang menghirup' : 'Tingkat absolut'}
                        </span>
                      </div>
                      {tersedia?.alasan && (
                        <p data-alasan-mode className="px-4 pb-2 text-[11px] leading-snug text-amber-900 dark:text-amber-200">{tersedia.alasan}</p>
                      )}
                    {roadDisplayMode === 'traffic' && (
                      <div className="px-4 pb-1">
                        <TrafficLegend pollutant={pollutant} />
                      </div>
                    )}
                    {roadDisplayMode === 'harga' && (
                      <div className="px-4 pb-1">
                        <HargaLegend />
                      </div>
                    )}

                    {/* Active pollutant info */}
                    <div className="p-4">
                      {/* M-F38: the index header and its colour bar describe the 'Udara total' mode only; in 'Asap
                          kendaraan' and 'Harga hirup' it stood under their own legend as "AQI (US EPA)" */}
                      {roadDisplayMode === 'total' && (<>
                      <div className="flex items-center justify-between mb-3">
                        <div>
                          <p className="text-sm font-bold text-gray-900 dark:text-white">
                            {activePollutant.label}
                            {activePollutant.unit && (
                              <span className="text-xs font-normal text-gray-600 dark:text-gray-400 ml-1">
                                ({activePollutant.unit})
                              </span>
                            )}
                          </p>
                          <p className="text-[10px] text-gray-600 dark:text-gray-400 mt-0.5">
                            {activePollutant.description}
                          </p>
                        </div>
                      </div>

                      {/* Gradient color bar */}
                      <div className="mb-2">
                        <div
                          className="h-3 rounded-full w-full"
                          style={{ background: `linear-gradient(to right, ${gradient})` }}
                        />
                      </div>

                      {/* Scale labels — show units for concentration mode */}
                      <div className="flex justify-between px-0.5">
                        <span className="text-[9px] font-mono text-gray-600 dark:text-gray-400">
                          {pollutant === 'aqi' ? 'Baik' : `${colorStops[0].v}`}
                        </span>
                        <span className="text-[9px] font-mono text-gray-600 dark:text-gray-400">
                          {colorStops[Math.floor(colorStops.length / 2)].v}{pollutant !== 'aqi' && ' µg/m³'}
                        </span>
                        <span className="text-[9px] font-mono text-gray-600 dark:text-gray-400">
                          {pollutant === 'aqi' ? 'Berbahaya' : `${colorStops[colorStops.length - 1].v}`}
                        </span>
                      </div>
                      </>)}

                      {/* Inspect hint: a plain tap on a coloured road opens its estimate (static field popup) */}
                      <p className="mt-2 text-[10px] text-gray-600 dark:text-gray-400 italic">
                        Ketuk jalan berwarna untuk lihat perkiraan PM2,5, rentang, dan keyakinan.
                      </p>

                      {/* Weather & data status bar */}
                      {roadLayerMeta && roadLayerMeta.count > 0 && (<>
                        <div className="mt-3 flex items-center gap-3 text-[10px] text-gray-600 dark:text-gray-400">
                          <div className="flex items-center gap-1">
                            <Wind className="w-3 h-3" />
                            <span>{(roadLayerMeta.wind_speed ?? 0).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m/s</span>
                          </div>
                          {roadLayerMeta.waqi_station && (
                            <div className="flex items-center gap-1 truncate">
                              <Activity className="w-3 h-3 flex-shrink-0" />
                              <span className="truncate">{roadLayerMeta.waqi_station}</span>
                            </div>
                          )}
                          {roadLayerMeta.satellite_no2 && (
                            <div className="flex items-center gap-1">
                              <Radio className="w-3 h-3 text-violet-500" />
                              <span className="text-violet-500">S5P</span>
                            </div>
                          )}
                          <div className="ml-auto flex items-center gap-1">
                            <span>{roadLayerMeta.count} ruas</span>
                          </div>
                        </div>
                        {roadLayerMeta.iqair_validation && (
                          <div className={`mt-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] border ${
                            roadLayerMeta.iqair_validation === 'cross-validated'
                              ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/25'
                              : roadLayerMeta.iqair_validation === 'partially-validated'
                              ? 'bg-amber-500/15 text-amber-500 border-amber-500/25'
                              : 'bg-red-500/15 text-red-500 border-red-500/25'
                          }`}>
                            <ShieldCheck className="w-3 h-3" />
                            <span>
                              {roadLayerMeta.iqair_validation === 'cross-validated' ? 'Verified by IQAir'
                                : roadLayerMeta.iqair_validation === 'partially-validated' ? 'Partially verified'
                                : 'IQAir divergent'}
                            </span>
                            {roadLayerMeta.iqair_aqi != null && (
                              <span className="font-semibold">AQI {roadLayerMeta.iqair_aqi}</span>
                            )}
                          </div>
                        )}
                      </>)}

                      {/* Forecast time slider */}
                      <div className="mt-4 p-3 rounded-xl bg-white dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/50">
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-sky-500" />
                            <span className="text-[10px] font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider">
                              Prakiraan
                            </span>
                          </div>
                          <span className="text-xs font-bold text-sky-700 dark:text-sky-400">
                            {forecastHour === 0
                              ? 'Sekarang'
                              : forecastOptions?.find((o) => o.ahead === forecastHour)?.label ?? `+${forecastHour} jam (${clockIn(forecastHour)})`
                            }
                          </span>
                        </div>
                        {forecastOptions ? (
                          <>
                            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Jam prakiraan">
                              {[{ ahead: 0, label: 'Sekarang' }, ...forecastOptions].map((o) => (
                                <button key={o.ahead} type="button" aria-pressed={forecastHour === o.ahead} onClick={() => onForecastHourChange?.(o.ahead)}
                                  className={`min-h-8 rounded-full px-2.5 text-[11px] font-semibold ${forecastHour === o.ahead ? 'bg-sky-700 text-white' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200'}`}>
                                  {o.label}
                                </button>
                              ))}
                            </div>
                            <p className="mt-1.5 text-[10.5px] leading-snug text-gray-600 dark:text-gray-400">Prakiraan hanya untuk asap kendaraan (mode Asap kendaraan): angin prakiraan dan pola lalu lintas jam itu. Udara latar tetap jam ini.</p>
                          </>
                        ) : (
                          <>
                        <input
                            type="range"
                            aria-label="Jam prakiraan"
                            aria-valuetext={forecastHour === 0 ? 'Sekarang' : `${forecastHour} jam ke depan`}
                            min={0}
                            max={24}
                            step={1}
                            value={forecastHour}
                            onChange={(e) => onForecastHourChange?.(parseInt(e.target.value))}
                            className="w-full h-1.5 rounded-full appearance-none cursor-pointer bg-gradient-to-r from-sky-200 to-sky-500 dark:from-sky-800 dark:to-sky-400 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-sky-500"
                          />
                          <div className="flex justify-between mt-1">
                            <span className="text-[9px] text-gray-600 dark:text-gray-400">Sekarang</span>
                            <span className="text-[9px] text-gray-600 dark:text-gray-400">+12h</span>
                            <span className="text-[9px] text-gray-600 dark:text-gray-400">+24h</span>
                          </div>
                          </>
                        )}
                      </div>

                      {/* Description tip */}
                      {roadDisplayMode === 'total' && <div className="mt-3 flex items-start gap-2 p-2.5 rounded-xl bg-white dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700/50">
                        <Activity className="w-3.5 h-3.5 text-sky-500 mt-0.5 flex-shrink-0" />
                        <p className="text-[10px] text-gray-500 dark:text-gray-400 leading-relaxed">
                          {pollutant === 'aqi'
                            ? 'Indeks kualitas udara menggabungkan semua pencemar menjadi satu angka 0-500, sehingga warna jalan hampir seragam. Pilih tab pencemar untuk melihat beda antar-ruas.'
                            : `Konsentrasi ${activePollutant.label} per ruas: udara latar dari sensor warga (Badung–Denpasar) atau model CAMS (Kota Bogor, indikatif), ditambah asap kendaraan dari lalu lintas dan angin ${forecastHour > 0 ? 'prakiraan' : 'jam ini'}. Ketuk jalan untuk melihat rentang 95%.`
                          }
                        </p>
                      </div>}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
