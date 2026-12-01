import { describe, expect, it } from 'vitest';
import { bacaanUntukKota } from '../src/lib/bacaanKota';
import type { AirQualityData } from '../src/types';

const bacaan = (lat: number, lng: number, pm25: number) => ({ aqi: 50, level: 'good', pm25, pm10: NaN, o3: NaN, no2: NaN, co: NaN, so2: null, timestamp: '2026-12-02T01:00:00Z', location: { lat, lng } }) as AirQualityData;
const bogor = { lat: -6.5971, lng: 106.806 };

describe('M-D09: a city page shows only its own reading', () => {
  it('hides the reading the store held from the previous city (another slug)', () => {
    const denpasar = bacaan(-8.65, 115.22, 21);
    expect(bacaanUntukKota({ slug: 'denpasar', data: denpasar }, 'bogor', bogor)).toBeNull();
  });

  it('hides a slow answer for the previous city that lands after this page opened', () => {
    const lambat = bacaan(-8.65, 115.22, 21);
    expect(bacaanUntukKota({ slug: 'bogor', data: lambat }, 'bogor', bogor)).toBeNull();
  });

  it('shows the reading of this city, also after the map was panned within it', () => {
    const pusat = bacaan(-6.6, 106.8, 35);
    expect(bacaanUntukKota({ slug: 'bogor', data: pusat }, 'bogor', bogor)?.pm25).toBe(35);
    const geser = bacaan(-6.48, 106.85, 40);
    expect(bacaanUntukKota({ slug: 'bogor', data: geser }, 'bogor', bogor)?.pm25).toBe(40);
  });

  it('shows nothing before any reading arrived', () => {
    expect(bacaanUntukKota(null, 'bogor', bogor)).toBeNull();
    expect(bacaanUntukKota({ slug: 'bogor', data: bacaan(-6.6, 106.8, 35) }, undefined, bogor)).toBeNull();
  });
});
