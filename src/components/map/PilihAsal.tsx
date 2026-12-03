import { useEffect, useRef, useState } from 'react';
import { ArrowUpDown, ChevronDown, Crosshair, Loader2, MapPin, MousePointerClick } from 'lucide-react';
import type { Titik } from '../../lib/route/asal';

interface Props {
  /** What the route starts from now (labelAsal). */
  label: string;
  onLokasiku: () => void;
  onPilihPeta: () => void;
  onTempat: (t: Titik) => void;
  /** Swap start and destination; absent when one of them is not known. */
  onTukar?: () => void;
  cari: (q: string) => Promise<Titik[]>;
}

/**
 * M-D195 (Tristan 3 Dec, as Google Maps "Choose start location"): the "Dari" field of the route panel. Tapping it opens a
 * search for the start by name (the region packs, also without internet), Lokasiku, and Pilih di peta; the swap button
 * changes start and destination.
 */
export default function PilihAsal({ label, onLokasiku, onPilihPeta, onTempat, onTukar, cari }: Props) {
  const [buka, setBuka] = useState(false);
  const [q, setQ] = useState('');
  const [hasil, setHasil] = useState<Titik[]>([]);
  const [memuat, setMemuat] = useState(false);
  const seq = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!buka) return;
    inputRef.current?.focus();
  }, [buka]);

  // the search runs from the typing handler (debounced), not from an effect: no state set during an effect
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const ketik = (v: string) => {
    setQ(v);
    if (timer.current) clearTimeout(timer.current);
    const n = ++seq.current;
    if (v.trim().length < 2) { setHasil([]); setMemuat(false); return; }
    setMemuat(true);
    timer.current = setTimeout(() => {
      cari(v).then((r) => { if (n === seq.current) { setHasil(r); setMemuat(false); } })
        .catch(() => { if (n === seq.current) { setHasil([]); setMemuat(false); } });
    }, 250);
  };

  const tutup = () => { ++seq.current; setBuka(false); setQ(''); setHasil([]); setMemuat(false); };
  const pilihan = 'w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-800/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600';

  return (
    <div className="mb-3 rounded-2xl bg-white dark:bg-gray-900/60 ring-1 ring-gray-200 dark:ring-gray-700/40 p-2" data-pilih-asal>
      <div className="flex items-center gap-2">
        <span className="pl-1 text-xs font-semibold text-gray-500 dark:text-gray-400 shrink-0">Dari</span>
        <button type="button" onClick={() => (buka ? tutup() : setBuka(true))} aria-expanded={buka} aria-controls="pilih-asal-panel"
          className="flex-1 min-w-0 flex items-center gap-1.5 rounded-xl px-2 py-2 text-left text-sm font-semibold text-teal-800 dark:text-teal-300 hover:bg-gray-100 dark:hover:bg-gray-800/60">
          <span className="truncate">{label}</span>
          <ChevronDown className={`w-4 h-4 shrink-0 transition ${buka ? 'rotate-180' : ''}`} />
          <span className="sr-only">, ganti titik berangkat</span>
        </button>
        {onTukar && (
          <button type="button" onClick={onTukar} aria-label="Tukar titik berangkat dan tujuan" title="Tukar titik berangkat dan tujuan"
            className="shrink-0 rounded-full p-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800/60">
            <ArrowUpDown className="w-4 h-4" />
          </button>
        )}
      </div>
      {buka && (
        <div id="pilih-asal-panel" className="mt-2 space-y-1">
          <div className="relative">
            <input ref={inputRef} id="asal-input" type="search" value={q} onChange={(e) => ketik(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') tutup(); if (e.key === 'Enter' && hasil[0]) { onTempat(hasil[0]); tutup(); } }}
              aria-label="Cari titik berangkat" placeholder="Cari titik berangkat, mis. Stasiun Bogor" autoComplete="off"
              className="w-full rounded-xl bg-gray-50 dark:bg-gray-800/70 border border-gray-300 dark:border-gray-600 px-3 py-2.5 text-base text-gray-900 dark:text-gray-100 placeholder:text-gray-500" />
            {memuat && <Loader2 className="absolute right-3 top-3 w-4 h-4 animate-spin text-gray-400" aria-hidden />}
          </div>
          {hasil.map((t) => (
            <button key={`${t.name}@${t.lat},${t.lng}`} type="button" className={pilihan} onClick={() => { onTempat(t); tutup(); }} translate="no">
              <MapPin className="w-4 h-4 shrink-0 text-gray-500" /> <span className="truncate">{t.name}</span>
            </button>
          ))}
          {q.trim().length >= 2 && !memuat && !hasil.length && (
            <p className="px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400">Tidak ketemu di Kota Bogor dan Badung-Denpasar; pakai Pilih di peta.</p>
          )}
          <button type="button" className={pilihan} onClick={() => { onLokasiku(); tutup(); }}>
            <Crosshair className="w-4 h-4 shrink-0 text-teal-700 dark:text-teal-300" /> Lokasiku
          </button>
          <button type="button" className={pilihan} onClick={() => { onPilihPeta(); tutup(); }}>
            <MousePointerClick className="w-4 h-4 shrink-0 text-teal-700 dark:text-teal-300" /> Pilih di peta
          </button>
        </div>
      )}
    </div>
  );
}
