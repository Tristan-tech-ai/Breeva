import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { adaRiwayat, kembali, klikKembali, tautanDalam } from '../src/lib/kembali';
import { bacaPandang, simpanPandang } from '../src/lib/pandangBeranda';

describe('tombol kembali mengikuti riwayat di dalam aplikasi (M-F114)', () => {
  it('ada riwayat bila history.state.idx > 0 (React Router)', () => {
    expect(adaRiwayat({ idx: 2, key: 'x' })).toBe(true);
    expect(adaRiwayat({ idx: 0 })).toBe(false);
    expect(adaRiwayat(null)).toBe(false);
  });
  it('dengan riwayat: satu langkah mundur; dibuka langsung (QR): ke induk', () => {
    const nav = vi.fn();
    kembali(nav, '/pantau', { idx: 3 });
    expect(nav).toHaveBeenLastCalledWith(-1);
    kembali(nav, '/pantau', { idx: 0 });
    expect(nav).toHaveBeenLastCalledWith('/pantau');
    const e = { preventDefault: vi.fn() };
    klikKembali(e, nav, { idx: 1 });
    expect(e.preventDefault).toHaveBeenCalled();
    const e2 = { preventDefault: vi.fn() };
    klikKembali(e2, nav, { idx: 0 });
    expect(e2.preventDefault).not.toHaveBeenCalled();
  });
  it('tautan popup peta: jalur sendiri dibuka di dalam aplikasi; situs lain, tab baru, tombol pengubah tidak', () => {
    const O = 'https://breeva.site';
    expect(tautanDalam('/pantau/kabupaten-karangasem', O)).toBe('/pantau/kabupaten-karangasem');
    expect(tautanDalam('https://breeva.site/sensor/titik?wilayah=kota_bogor', O)).toBe('/sensor/titik?wilayah=kota_bogor');
    expect(tautanDalam('https://aqicn.org/x', O)).toBeNull();
    expect(tautanDalam('/pantau', O, { target: '_blank' })).toBeNull();
    expect(tautanDalam('/pantau', O, { modifier: true })).toBeNull();
  });
  it('halaman yang dulu ke induk tetap kini memakai kembali/klikKembali', () => {
    for (const f of ['CityAirPage', 'ExploreMapPage', 'PantauPage', 'PemerintahPage', 'SensorPage']) {
      const s = readFileSync(`src/pages/${f}.tsx`, 'utf8');
      expect(s, f).toMatch(/kembali\(navigate, '|klikKembali\(e, navigate\)/);
    }
    expect(readFileSync('src/components/map/LeafletMap.tsx', 'utf8')).toMatch(/<PopupLinkDalamAplikasi \/>/);
  });
});

describe('Beranda mengingat pandangan peta (M-F114)', () => {
  const toko = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
  it('disimpan lalu dibaca dalam 2 jam; lebih tua atau rusak diabaikan', () => {
    const s = toko();
    simpanPandang({ lat: -8.5, lng: 115.6, zoom: 12 }, s, 1000);
    expect(bacaPandang(s, 1000 + 60_000)).toEqual({ lat: -8.5, lng: 115.6, zoom: 12 });
    expect(bacaPandang(s, 1000 + 3 * 3600_000)).toBeNull();
    s.setItem('breeva-pandang-beranda', '{rusak');
    expect(bacaPandang(s, 2000)).toBeNull();
    expect(bacaPandang(null)).toBeNull();
  });
  it('HomePage memulihkan pandangan dan menyimpannya tiap peta bergerak', () => {
    const src = readFileSync('src/pages/HomePage.tsx', 'utf8');
    expect(src).toMatch(/bacaPandang\(\)/);
    expect(src).toMatch(/simpanPandang\(\{ lat: c\.lat, lng: c\.lng, zoom \}\)/);
    expect(src).toMatch(/initialCenter=\{pandangAwal/);
  });
});
