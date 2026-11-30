import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { JALAN, type DaftarPrioritas } from '../src/lib/prioritas';

// M-F34: /prioritas Kota Bogor showed "23 m dari motorway" for number 3; every road class of the published lists needs a word.
describe('road class words of the priority lists (M-F34)', () => {
  it('every nearest-road class in both lists has an Indonesian word', () => {
    for (const w of ['kota_bogor', 'badung_denpasar']) {
      const d = JSON.parse(readFileSync(`public/data/prioritas/${w}.json`, 'utf8')) as DaftarPrioritas;
      const tanpa = [...new Set(d.fasilitas.map((f) => f.jalan_terdekat))].filter((k) => !JALAN[k]);
      expect(tanpa, w).toEqual([]);
    }
    expect(JALAN.motorway).toBe('jalan tol');
  });
});
