import { describe, expect, it } from 'vitest';
import { TEMPAT_TAMBAHAN } from '../src/lib/poiTambahan';
import { denganTambahan, poiCategoryLabel, searchPoiPack, tambahanPoi } from '../src/lib/poiPack';
import type { POI } from '../src/lib/poi-api';

// M-F37 (uji cari juri di Bogor, 1 Des): the pack had no rail or government category, so "Stasiun Bogor" found two
// minimarkets and "Balai Kota Bogor" the mosque beside the town hall.
const ftUnpak = { lat: -6.59872, lng: 106.80963 };
const pack: POI[] = [
  { id: 'a', name: 'Minimarket Stasiun Bogor', category: 'commercial', coordinate: { lat: -6.59446, lng: 106.79076 }, types: ['commercial.convenience', 'commercial'] },
  { id: 'b', name: 'Alfamart Stasiun Bogor', category: 'commercial', coordinate: { lat: -6.59542, lng: 106.79044 }, types: ['commercial.convenience', 'commercial'] },
  { id: 'c', name: 'Masjid Balai Kota Bogor', category: 'religion', coordinate: { lat: -6.59537, lng: 106.79339 }, types: ['religion.place_of_worship.islam'] },
];

describe('search-only stations and government offices (M-F37)', () => {
  it('the generated list holds the Bogor station and town hall from OpenStreetMap, and no train in Bali', () => {
    const bogor = TEMPAT_TAMBAHAN.kota_bogor;
    const st = bogor.find(([n]) => n === 'Stasiun Bogor')!;
    expect(st[1]).toBe('public_transport.train');
    expect(Math.abs(st[2] / 1e5 - -6.5943)).toBeLessThan(0.002);
    expect(bogor.some(([n, c]) => /Balai Kota Bogor/.test(n) && c === 'service.government')).toBe(true);
    expect(TEMPAT_TAMBAHAN.badung_denpasar.some(([, c]) => c === 'public_transport.train')).toBe(false);
    expect(TEMPAT_TAMBAHAN.badung_denpasar.length).toBeGreaterThan(50);
  });

  it('a station and the town hall now lead the search near FT Unpak', async () => {
    const all = await denganTambahan(pack, 'kota_bogor');
    const st = searchPoiPack(all, 'Stasiun Bogor', ftUnpak, 3);
    expect(st[0].name).toBe('Stasiun Bogor'); // the exact name before the nearer "Stasiun Bogor Paledang"
    expect(st[0].types?.[0]).toBe('public_transport.train');
    expect(searchPoiPack(all, 'stasiun bogor paledang', ftUnpak, 1)[0].name).toBe('Stasiun Bogor Paledang');
    const bk = searchPoiPack(all, 'Balai Kota Bogor', ftUnpak, 3).map((p) => p.name);
    expect(bk).toContain('Gedung Balai Kota Bogor');
  });

  it('keeps the pack array itself unchanged (the map layer reads it) and merges once per pack', async () => {
    const a = await denganTambahan(pack, 'kota_bogor');
    expect(await denganTambahan(pack, 'kota_bogor')).toBe(a);
    expect(pack).toHaveLength(3);
    expect(a.length).toBe(3 + TEMPAT_TAMBAHAN.kota_bogor.length);
  });

  it('labels the new categories in Indonesian', () => {
    expect(poiCategoryLabel('public_transport.train')).toBe('Stasiun kereta');
    expect(poiCategoryLabel('service.government')).toBe('Kantor pemerintah');
    expect(tambahanPoi('kota_bogor', [['Stasiun X', 'public_transport.train', -659429, 10679077]])[0].types).toEqual(['public_transport.train', 'public_transport']);
  });
});

describe('the place search of the app reads the supplement (M-F37)', () => {
  it('mapStore searches the pack together with the extra places', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/stores/mapStore.ts', 'utf8')).toMatch(/searchPoiPack\(await denganTambahan\(await loadPoiPack\(/);
  });
});
