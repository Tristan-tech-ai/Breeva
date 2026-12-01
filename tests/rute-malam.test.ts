import { describe, expect, it } from 'vitest';
import { routeCards, ruteBermakna, EXHAUST_FLOOR } from '../src/lib/route/summary';
import type { WalkRoute } from '../src/lib/route/client';

const rute = (timeS: number, exhMean: number, lengthM = timeS * 1.3): WalkRoute =>
  ({ coords: [], edges: [], lengthM, timeS, exhMean, no2Mean: 10, pm25Mean: 20 } as unknown as WalkRoute);

// M-D05: a night with no exhaust anywhere shows only the fastest route
describe('route cards when every route is practically free of exhaust (M-D05)', () => {
  it('keeps only the fastest card', () => {
    const malam = [rute(600, 0.2), rute(640, 0.1), rute(1260, 0.05)];
    expect(ruteBermakna(malam)).toHaveLength(1);
    const c = routeCards(malam);
    expect(c).toHaveLength(1);
    expect(c[0].label).toBe('Tercepat');
    expect(c[0].headline).toBe('Hampir tanpa asap kendaraan di sepanjang rute');
  });
  it('keeps every card when one route has exhaust worth avoiding', () => {
    const siang = [rute(600, 12), rute(640, 8), rute(700, 3)];
    expect(routeCards(siang)).toHaveLength(3);
    const campur = [rute(600, EXHAUST_FLOOR + 0.1), rute(640, 0.1)];
    expect(routeCards(campur)).toHaveLength(2);
  });
});
