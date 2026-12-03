import { describe, expect, it } from 'vitest';
import { goresanDiam, medanLayar, pxPerBingkai, type WindFile } from '../src/lib/nasional/angin';

// M-D251 (Tristan 3 Dec, a friend's laptop with animation effects off: still wind with two long straight lines across the map)
const wind: WindFile = {
  format: 'angin', updated_at: '2026-12-01T14:00:00Z', sumber: 'uji', grid: { lon0: 105.8, lat0: -7.6, step: 1, nx: 3, ny: 3 },
  hours: ['2026-12-01T14:00:00Z'],
  speed: Array.from({ length: 9 }, () => [30]), dir: Array.from({ length: 9 }, () => [270]), // from the west: blows to +x
};
const keLonLat = (x: number, y: number): [number, number] => [106.0 + (x / 400) * 1.0, -6.0 - (y / 300) * 1.0];

describe('M-D251 still wind streaks (reduced motion)', () => {
  const m = medanLayar(wind, 0, 400, 300, 24, keLonLat);
  const maks = 8 * pxPerBingkai(30) + 1e-6;

  it('a particle that leaves the screen mid-streak ends its streak at its last step, not at the reseeded spot', () => {
    const p = { x: 398, y: 150, umur: 0 };
    const g = goresanDiam(p, m, 400, 300, () => 0.5)!;
    expect(g).not.toBeNull();
    expect(g[0]).toBe(398);
    expect(g[2]).toBeGreaterThan(398); // moved right, towards the edge
    expect(Math.hypot(g[2] - g[0], g[3] - g[1])).toBeLessThanOrEqual(maks);
    // the particle itself was reseeded in the middle of the screen (acak 0.5): the old code drew a line to there
    expect(p.x).toBe(200);
  });

  it('a particle inside the screen draws a streak of eight steps along the wind', () => {
    const p = { x: 100, y: 150, umur: 50 };
    const g = goresanDiam(p, m, 400, 300, () => 0.5)!;
    expect(g[2] - g[0]).toBeCloseTo(8 * pxPerBingkai(30), 3);
    expect(Math.abs(g[3] - g[1])).toBeLessThan(1);
    expect(g[4]).toBe(4); // 30 km/h and more: the strongest band
  });

  it('no streak when the particle starts outside the field', () => {
    expect(goresanDiam({ x: -5, y: 150, umur: 0 }, m, 400, 300, () => 0.5)).toBeNull();
  });
});
