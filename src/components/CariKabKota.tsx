import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { cariKabKota } from '../lib/nasional/kabkota';

/**
 * M-D39 (Tristan, 2 Des: "di sini harusnya bisa cari dengan mengetik juga, sama seperti di pemantauan"): a type-to-search
 * box for a kab/kota, the same search as /pantau (cariKabKota: name or province, names that start with the letters first).
 * Arrow down moves into the answers, arrows move between them, Enter picks (in the box: the first answer), Esc goes back.
 */
export interface PilihanKab { slug: string; nama: string; provinsi: string }

export default function CariKabKota({ daftar, onPilih, label = 'Cari kabupaten atau kota' }: {
  daftar: PilihanKab[]; onPilih: (slug: string) => void; label?: string;
}) {
  const [q, setQ] = useState('');
  const hasil = useMemo(() => cariKabKota(daftar, q), [daftar, q]);
  const kotak = useRef<HTMLInputElement>(null);
  const daftarRef = useRef<HTMLUListElement>(null);
  const tombol = () => [...(daftarRef.current?.querySelectorAll<HTMLButtonElement>('button[data-hasil-kab]') ?? [])];
  const pilih = (slug: string) => { setQ(''); onPilih(slug); };
  const diKotak = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && hasil.length) { e.preventDefault(); tombol()[0]?.focus(); }
    else if (e.key === 'Enter' && hasil.length) { e.preventDefault(); pilih(hasil[0].slug); }
    else if (e.key === 'Escape') setQ('');
  };
  const diHasil = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const t = tombol();
    if (e.key === 'ArrowDown') { e.preventDefault(); t[Math.min(t.length - 1, i + 1)]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (i === 0) kotak.current?.focus(); else t[i - 1]?.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); kotak.current?.focus(); }
  };
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-2 rounded-2xl border border-gray-200 bg-white px-3 dark:border-gray-800 dark:bg-gray-900">
        <span className="sr-only">{label}</span>
        <input ref={kotak} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={diKotak} data-cari-kab
          placeholder={`Cari ${daftar.length ? daftar.length.toLocaleString('id-ID') : ''} kabupaten/kota`}
          className="flex-1 bg-transparent py-2.5 text-sm text-gray-900 outline-none dark:text-gray-100" />
      </label>
      {hasil.length > 0 && (
        <ul ref={daftarRef} className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900">
          {hasil.map((k, i) => (
            <li key={k.slug}>
              <button type="button" data-hasil-kab onClick={() => pilih(k.slug)} onKeyDown={(e) => diHasil(e, i)} translate="no"
                className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm focus:bg-sky-50 focus:outline-none dark:focus:bg-sky-950">
                <span className="font-semibold text-gray-900 dark:text-white">{k.nama}</span>
                <span className="text-xs text-gray-600 dark:text-gray-400">{k.provinsi}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
