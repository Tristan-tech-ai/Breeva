import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseViewLink, searchDenganPusat } from '../src/lib/route/share';

describe('/peta menyimpan pandangan di alamat (M-F115)', () => {
  it('pusat ditulis 5 desimal dan zoom bulat; parameter lain tetap; dibaca kembali sama', () => {
    const s = searchDenganPusat('?wilayah=kota_bogor', { lat: -6.597512345, lng: 106.79912345 }, 14.6);
    expect(s).toBe('?wilayah=kota_bogor&pusat=-6.59751,106.79912,15');
    expect(parseViewLink(s)).toEqual({ lat: -6.59751, lng: 106.79912, zoom: 15 });
    expect(searchDenganPusat('?pusat=1,2,3', { lat: -8.1, lng: 115.2 }, 25)).toBe('?pusat=-8.10000,115.20000,19');
  });
  it('ExploreMapPage menulis pusat lewat replaceState kecuali tautan rute/sekolah', () => {
    const src = readFileSync('src/pages/ExploreMapPage.tsx', 'utf8');
    expect(src).toMatch(/zoom != null && !link && !destParam/);
    expect(src).toMatch(/window\.history\.replaceState\(window\.history\.state/);
  });
  it('kamera peta tidak menarik pandangan awal halaman ke pusat lama (M-F114)', () => {
    const src = readFileSync('src/components/map/LeafletMap.tsx', 'utf8');
    expect(src).toMatch(/if \(initialCenter\) return \{ lat: center\.lat, lng: center\.lng \}/);
  });
});
