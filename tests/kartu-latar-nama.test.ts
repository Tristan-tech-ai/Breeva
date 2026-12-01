import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AQICard from '../src/components/features/AQICard';
import { LATAR_LAYER_SOURCE } from '../src/lib/nasional/bacaanLatar';
import type { AirQualityData } from '../src/types';

const latar = {
  aqi: 170, level: 'unhealthy', pm25: 92.8, pm10: NaN, o3: NaN, no2: NaN, co: NaN, so2: null,
  timestamp: new Date().toISOString(), location: { lat: -6.91, lng: 107.61 }, layer_source: LATAR_LAYER_SOURCE,
  utc_offset_h: 7, wilayah_nama: 'Kota Bandung', tingkat_latar: 'indikatif',
} as AirQualityData;

describe('M-D06: the card names the kab/kota background it reads', () => {
  it('shows the kab/kota and its level, not "model global", even when the page marks the area indicative', () => {
    const html = renderToStaticMarkup(h(AQICard, { data: latar, indikatif: true }));
    expect(html).toMatch(/data-latar-wilayah="true"[^>]*>Kota Bandung</);
    expect(html).toMatch(/data-latar-tingkat="true"[^>]*>indikatif</);
    expect(html).not.toMatch(/model global/);
  });

  it('a measured kab/kota says "terukur"', () => {
    const html = renderToStaticMarkup(h(AQICard, { data: { ...latar, tingkat_latar: 'terukur' } }));
    expect(html).toMatch(/>terukur</);
  });
});

describe('M-D11: place and facility names are not translated or checked as English', () => {
  const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  it('search results, recent searches, the priority list and sensor-site schools carry translate="no"', () => {
    expect(src('components/map/SearchBar.tsx')).toMatch(/data-nama-hasil translate="no"/);
    expect(src('components/map/SearchBar.tsx')).toMatch(/translate="no">\{result\.name\}/);
    expect(src('pages/PrioritasPage.tsx')).toMatch(/translate="no">\{f\.nama\}/);
    expect(src('pages/SensorTitikPage.tsx')).toMatch(/translate="no">\{t\.nama\}/);
  });
});
