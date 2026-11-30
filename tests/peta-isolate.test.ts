import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-F83 (uji /peta mode gelap, 1 Des): scrolling /peta with a route on, the map's "Selesai rute" button (absolute, high
// z-index, outside the Leaflet container) drew over the sticky header (z-30) and its back button. The map card now makes its
// own stacking context; Leaflet's panes and controls were already held by .leaflet-container { z-index: 0 }.
describe('map overlays stay under the sticky header (M-F83)', () => {
  it('the /peta map card isolates its stacking context', () => {
    const src = readFileSync('src/pages/ExploreMapPage.tsx', 'utf8');
    expect(src).toMatch(/className=\{`relative isolate rounded-3xl overflow-hidden/);
  });

  it('the Leaflet container keeps its own stacking context', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toMatch(/\.leaflet-container \{[^}]*z-index: 0 !important;/);
  });
});
