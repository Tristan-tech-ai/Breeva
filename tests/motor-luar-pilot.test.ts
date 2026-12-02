import { describe, expect, it } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import WalkRouteCards from '../src/components/map/WalkRouteCards';
import { routeCards } from '../src/lib/route/summary';
import type { WalkRoute } from '../src/lib/route/client';
import { CARA_MOTOR_NASIONAL, CATATAN_NASIONAL, CATATAN_NASIONAL_MOTOR, TANPA_DUA_ANGKA } from '../src/lib/nasional/ruteNasional';

// M-D110 (Tristan 2 Des, motor 44,6 km in north Bali: "katanya ada dua angka? apa memang ga keliatan?"): outside the
// pilot regions there is no Dua angka card; the cards must say so first and must not describe harga hirup as used.
const r = (o: Partial<WalkRoute>): WalkRoute => ({ lengthM: 44610, timeS: 4920, pm25Mean: 20, no2Mean: 30, exhMean: 26, coords: [], w: 0, ...o });
const cards = routeCards([r({}), r({ timeS: 6480, exhMean: 15 })]);

describe('motor outside the pilot regions (M-D110)', () => {
  it('the note starts with why there is no Dua angka card', () => {
    expect(CATATAN_NASIONAL_MOTOR.startsWith(TANPA_DUA_ANGKA)).toBe(true);
    expect(TANPA_DUA_ANGKA).toMatch(/Dua angka/);
    expect(TANPA_DUA_ANGKA).toMatch(/Kota Bogor dan Badung–Denpasar/);
    expect(CATATAN_NASIONAL_MOTOR).toContain(CATATAN_NASIONAL);
  });

  it('outside the pilot, "Cara menghitung" of a motor route does not claim harga hirup or the Darurat card', () => {
    const html = renderToStaticMarkup(h(WalkRouteCards, { state: { status: '', cards, catatan: CATATAN_NASIONAL_MOTOR }, mode: 'motor' }));
    expect(html).toContain(CARA_MOTOR_NASIONAL);
    expect(html).not.toContain('Motor: biaya rute menghitung paparan diri');
    expect(html).toContain('Kartu Dua angka');
  });

  it('inside the pilot (no note) the motor text still explains harga hirup', () => {
    const html = renderToStaticMarkup(h(WalkRouteCards, { state: { status: '', cards }, mode: 'motor' }));
    expect(html).toContain('Motor: biaya rute menghitung paparan diri');
    expect(html).not.toContain(CARA_MOTOR_NASIONAL);
  });
});
