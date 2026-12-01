import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { kabKotaDiTitik, latarSini, type KabKota } from '../src/lib/nasional/kabkota';
import { CITIES } from '../src/lib/cities';

// N-143: /udara/<kota> shows the same national background of its kab/kota as /pantau
const k = (slug: string, lon: number, lat: number, bbox: [number, number, number, number]): KabKota => ({ slug, nama: slug, provinsi: 'x', iso: 'x', lon, lat, bbox });
const kotaBandung = k('kota-bandung', 107.61, -6.92, [107.55, -6.97, 107.74, -6.84]);
const kabBandung = k('kabupaten-bandung', 107.6, -7.1, [107.2, -7.3, 107.9, -6.8]); // its box also holds the city

describe('kab/kota of a city page (N-143)', () => {
  it('picks the kab/kota whose box holds the point and whose centre is nearest', () => {
    const bandung = CITIES.find((c) => c.slug === 'bandung')!;
    expect(kabKotaDiTitik([kabBandung, kotaBandung], bandung.lat, bandung.lng)?.slug).toBe('kota-bandung');
  });
  it('falls back to the nearest centre, and is null for an empty index', () => {
    expect(kabKotaDiTitik([kabBandung, kotaBandung], -6.5, 107.0)?.slug).toBe('kota-bandung');
    expect(kabKotaDiTitik([], -6.9, 107.6)).toBeNull();
  });
  it('the card reads latarSini with the level word, and the old card is only a fallback', () => {
    const l = latarSini({ hours: ['2026-11-30T16:00:00Z'], wilayah: { 'kota-bandung': { v: [41.2], t: 'terkalibrasi', s: 0 } } } as never, 'kota-bandung', Date.parse('2026-11-30T16:10:00Z'));
    expect(l?.v).toBe(41.2);
    const src = readFileSync('src/pages/CityAirPage.tsx', 'utf8');
    expect(src).toContain('data-latar-kota');
    expect(src).toMatch(/TINGKAT_NILAI\[l\.t\]/);
    // M-D09: the fallback card shows only a reading taken after this city opened
    expect(src).toContain(') : (() => { const d = bacaanUntukKota(bacaan, slug, { lat: city.lat, lng: city.lng }); return d && <AQICard data={d} />; })()}');
  });
});
