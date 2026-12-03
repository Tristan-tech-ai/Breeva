import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// T12-108 (Tristan and Christian, rehearsal 3 Dec 19.18): "stasiun WAQI jangan divisualisasikan ... bikin bingung, card-nya
// dihilangkan". The station dots stay in Area buta sensor ("Titik biru: sensor dan stasiun yang ada").
describe('no WAQI station layer on screen (T12-108)', () => {
  it('the layer panel has no WAQI card, and Area buta sensor fills the row', () => {
    const src = readFileSync('src/components/map/MapLayersSheet.tsx', 'utf8');
    expect(src).not.toMatch(/Stasiun WAQI/);
    expect(src).not.toMatch(/onAQIStationsToggle/);
    expect(src).toMatch(/Area buta sensor/);
    expect(src).toMatch(/col-span-2 flex flex-col items-start gap-2 p-3\.5 rounded-2xl border-2 transition-all text-left \$\{showTitikSensor/);
  });

  it('Beranda never turns it on, even from a saved setting', () => {
    const src = readFileSync('src/pages/HomePage.tsx', 'utf8');
    expect(src).toMatch(/const showAQIStations = false;/);
    expect(src).not.toMatch(/setShowAQIStations/);
    expect(src).toMatch(/stasiun: false,/);
  });

  it('/peta and the city air pages do not show it either', () => {
    for (const f of ['src/pages/ExploreMapPage.tsx', 'src/pages/CityAirPage.tsx']) {
      const src = readFileSync(f, 'utf8');
      expect(src).not.toMatch(/showAQIStations/);
    }
  });
});
