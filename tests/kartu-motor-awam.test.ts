import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { routeCards, KETERANGAN_MOTOR, ARTI_HARGA_HIRUP } from '../src/lib/route/summary';
import type { WalkRoute } from '../src/lib/route/client';

// M-F07 (uji Chrome 30 Nov): "Darurat: tercepat, tanpa ...", "Dua angka (disarankan)" and "harga hirup 1,51x" were not explained
const r = (o: Partial<WalkRoute>): WalkRoute => ({ lengthM: 16000, timeS: 1740, pm25Mean: 20, no2Mean: 30, exhMean: 10, coords: [], w: 0, ...o });

describe('motor cards in plain words (M-F07)', () => {
  it('each motor card carries one plain sentence; walking cards carry none', () => {
    const c = routeCards([r({ kind: 'darurat', hargaMean: 1.51 }), r({ kind: 'dua-angka', hargaMean: 1.49, exhMean: 7 })]);
    expect(c[0].keterangan).toBe(KETERANGAN_MOTOR.darurat);
    expect(c[1].keterangan).toBe(KETERANGAN_MOTOR['dua-angka']);
    expect(c[0].keterangan).toMatch(/warga/);
    expect(routeCards([r({}), r({ exhMean: 5 })]).every((x) => x.keterangan === null)).toBe(true);
  });

  it('harga hirup has a one-sentence meaning the chip opens, with the reference value', () => {
    expect(ARTI_HARGA_HIRUP).toMatch(/1× sama dengan jalan rata-rata/);
    const ui = readFileSync('src/components/map/WalkRouteCards.tsx', 'utf8');
    expect(ui).toContain('data-arti-harga');
    expect(ui).toContain('{ARTI_HARGA_HIRUP}');
    expect(ui).toContain('data-keterangan');
  });
});
