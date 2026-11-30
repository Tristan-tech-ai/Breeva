import { describe, expect, it } from 'vitest';
import { petaDasarMenunggu } from '../src/lib/field/firstDraw';
import { FIELD_REGIONS } from '../src/lib/field/source';
import { bolehRuteNasional } from '../src/lib/nasional/ruteNasional';

// M-F04 (uji Chrome 30 Nov): /peta?rute= from Tabanan to Kuta stayed white for 75 s
describe('base map with a route link (M-F04)', () => {
  it('waits for the field only when the link starts inside a static-field region', () => {
    expect(petaDasarMenunggu({ lat: -8.6705, lng: 115.2126 }, FIELD_REGIONS)).toBe(true); // Denpasar
    expect(petaDasarMenunggu({ lat: -6.595, lng: 106.797 }, FIELD_REGIONS)).toBe(true); // Kota Bogor
    expect(petaDasarMenunggu({ lat: -8.54, lng: 115.125 }, FIELD_REGIONS)).toBe(false); // Tabanan kota
    expect(petaDasarMenunggu({ lat: -6.2, lng: 106.8 }, FIELD_REGIONS)).toBe(false); // Jakarta
  });

  it('a refused trip still has a reason to show on the map', () => {
    const r = bolehRuteNasional({ lat: -8.54, lng: 115.125 }, { lat: -8.54 + 0.3, lng: 115.125 }, 'walk');
    expect(r.boleh).toBe(false);
    if (!r.boleh) expect(r.alasan.length).toBeGreaterThan(40);
  });
});

// M-F11: Tabanan-Kuta opened at zoom 13 (held by the national layer) and showed only the middle of the route
describe('route link fit is not held by a layer zoom (M-F11)', () => {
  it('the main map has its own minimum zoom below the national layer', async () => {
    const { readFileSync } = await import('node:fs');
    const { PETA_MIN_ZOOM } = await import('../src/lib/mapPerf');
    const { NATIONAL_MIN_ZOOM } = await import('../src/lib/nasional/ubinView');
    expect(PETA_MIN_ZOOM).toBeLessThan(NATIONAL_MIN_ZOOM - 4);
    expect(readFileSync('src/components/map/LeafletMap.tsx', 'utf8')).toContain('minZoom={PETA_MIN_ZOOM}');
  });
});

// M-F06: a place picked in the /peta search offers a route to it
describe('search result offers a route on /peta (M-F06)', () => {
  it('the map page shows "Rute ke sini" for the chosen place and starts routing to it', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/pages/ExploreMapPage.tsx', 'utf8');
    expect(src).toContain('data-tawar-rute');
    expect(src).toMatch(/Rute ke sini/);
    expect(src).toMatch(/setSchoolDest\(\{ lat: tujuanCari\.lat, lng: tujuanCari\.lng/);
  });
});

describe('the chosen destination is named as a destination (M-F06)', () => {
  it('a place from the search is not called a school', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/components/map/SchoolPicker.tsx', 'utf8');
    expect(src).toContain('>Tujuan:</span>');
    expect(src).not.toContain('>Ke sekolah:</span>');
  });
});
