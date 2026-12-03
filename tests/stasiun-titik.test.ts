import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// T12-108 (Tristan 3 Dec): every WAQI station stays on the map, but only as a dot like Area buta sensor's sensor dots,
// with no AQI number, no AQI colour and no per-station reading ("titiknya tetap lengkap", "ga pakai aqi nya").
describe('WAQI stations as plain dots (T12-108)', () => {
  const src = readFileSync('src/components/map/AQIStationLayer.tsx', 'utf8');
  it('draws every station as a dot in the Area buta sensor style', () => {
    expect(src).toMatch(/L\.circleMarker\(\[s\.lat, s\.lon\], \{ renderer: rendererRef\.current, radius: 5, color: '#0c4a6e', weight: 1\.5, fillColor: '#22d3ee'/);
    expect(src).not.toMatch(/isNaN\(val\) \|\| val < 0\) continue/); // a station without a current value is still drawn
  });
  it('shows no AQI value anywhere and asks for no per-station reading', () => {
    expect(src).not.toMatch(/AQI AS/);
    expect(src).not.toMatch(/aqiColor|aqi-badge|waqi-feed|fetchFeed/);
    expect(src).toMatch(/Stasiun pemantau resmi \(lokasi dari World Air Quality Index Project\)/);
  });
  it('the layer panel offers it as Stasiun pemantau, and Beranda keeps the choice', () => {
    const sheet = readFileSync('src/components/map/MapLayersSheet.tsx', 'utf8');
    expect(sheet).toMatch(/Stasiun pemantau\n/);
    expect(sheet).toMatch(/Titik stasiun resmi di seluruh peta, tanpa angka/);
    expect(sheet).not.toMatch(/Stasiun WAQI/);
    const home = readFileSync('src/pages/HomePage.tsx', 'utf8');
    expect(home).toMatch(/useState\(setelanAwal\.stasiun\)/);
    expect(home).toMatch(/onAQIStationsToggle=\{\(\) => setShowAQIStations\(!showAQIStations\)\}/);
  });
  it('/peta and the city air pages show the dots', () => {
    for (const f of ['src/pages/ExploreMapPage.tsx', 'src/pages/CityAirPage.tsx']) expect(readFileSync(f, 'utf8')).toMatch(/showAQIOverlay showAQIStations showPOIs=\{false\}/);
  });
});
