import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { INERSIA_MAKS_PX_S, PETA_HEMAT } from '../src/lib/mapPerf';

// M-F09: a fast fling threw the map 175,079 px away (Leaflet inertiaMaxSpeed defaults to Infinity)
describe('map fling is bounded (M-F09)', () => {
  it('every map takes a finite inertia cap from the shared options', () => {
    expect(PETA_HEMAT.inertiaMaxSpeed).toBe(INERSIA_MAKS_PX_S);
    expect(Number.isFinite(INERSIA_MAKS_PX_S)).toBe(true);
    const glide = INERSIA_MAKS_PX_S ** 2 / (2 * 3000); // Leaflet inertiaDeceleration default 3000 px/s^2
    expect(glide).toBeLessThan(3000);
    for (const f of ['src/components/map/LeafletMap.tsx', 'src/components/pantau/PantauMap.tsx', 'src/components/sensor/PetaTitik.tsx']) {
      expect(readFileSync(f, 'utf8')).toMatch(/\{\.\.\.PETA_HEMAT\}/);
    }
  });
  // M-F134: a world copy dragged into view had no data layers
  it('every map jumps back to the first world copy instead of showing an empty copy', () => {
    expect(PETA_HEMAT.worldCopyJump).toBe(true);
  });
});
