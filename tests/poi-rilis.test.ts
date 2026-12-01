import { describe, expect, it } from 'vitest';
import { denganTambahan, loadPoiPack, POI_RELEASE, POI_RELEASE_LAMA, poiPackUrl, searchPoiPack, type PoiPackFile } from '../src/lib/poiPack';
import type { POI } from '../src/lib/poi-api';

// M-D10 (2 Dec 2026): the pack release 2026-10-21.2 carries train stations and government offices itself.
const ftUnpak = { lat: -6.59872, lng: 106.80963 };
const paketBaru: PoiPackFile = {
  format: 'breeva_poi', v: 1, region: 'kota_bogor', release: '2026-10-21.0',
  cats: ['commercial.convenience', 'public_transport.train', 'service.government'],
  pois: [['Alfamart Stasiun Bogor', 0, -659542, 10679044, ''], ['Stasiun Bogor', 1, -659429, 10679077, ''], ['Gedung Balai Kota Bogor', 2, -659508, 10679369, '']],
};
const paketLama: PoiPackFile = { ...paketBaru, cats: ['commercial.convenience'], pois: [['Alfamart Stasiun Bogor', 0, -659542, 10679044, '']] };
const bytes = (f: PoiPackFile) => new TextEncoder().encode(JSON.stringify(f));

describe('POI pack with stations and government offices (M-D10)', () => {
  it('the app reads the new release', () => {
    expect(POI_RELEASE).toBe('2026-10-21.2');
    expect(poiPackUrl('https://cdn.test', 'kota_bogor')).toBe('https://cdn.test/tiles/poi/2026-10-21.2/kota_bogor.json');
    expect(poiPackUrl('https://cdn.test', 'kota_bogor', '2026-10-21.1')).toBe('https://cdn.test/tiles/poi/2026-10-21.1/kota_bogor.json');
  });

  it('a new pack is searched alone (no extra places merged), and finds the station first', async () => {
    const pois = await loadPoiPack('https://a.test', 'kota_bogor', async () => bytes(paketBaru));
    const all = await denganTambahan(pois, 'kota_bogor');
    expect(all).toBe(pois);
    const st = searchPoiPack(all, 'Stasiun Bogor', ftUnpak, 3);
    expect(st[0].name).toBe('Stasiun Bogor');
  });

  it('without internet, a region saved before the update reads its older pack and still gets the stations', async () => {
    const dicoba: string[] = [];
    const ambil = async (url: string) => {
      dicoba.push(url);
      if (url.includes(`/${POI_RELEASE}/`)) throw new Error('offline, not cached');
      return bytes(paketLama);
    };
    const pois = await loadPoiPack('https://b.test', 'kota_bogor', ambil as never);
    expect(dicoba).toEqual([
      'https://b.test/tiles/poi/2026-10-21.2/kota_bogor.json',
      `https://b.test/tiles/poi/${POI_RELEASE_LAMA[0]}/kota_bogor.json`,
    ]);
    const all = await denganTambahan(pois as POI[], 'kota_bogor');
    expect(all.length).toBeGreaterThan(pois.length);
    expect(searchPoiPack(all, 'Stasiun Bogor', ftUnpak, 3)[0].name).toBe('Stasiun Bogor');
  });

  it('fails only when no release can be read', async () => {
    await expect(loadPoiPack('https://c.test', 'kota_bogor', (async () => { throw new Error('x'); }) as never)).rejects.toThrow('x');
  });
});
