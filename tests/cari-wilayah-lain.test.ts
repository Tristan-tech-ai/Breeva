import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cariDiWilayahLain } from '../src/lib/cariWilayahLain';
import type { POI } from '../src/lib/poi-api';

const poi = (id: string, name: string, lat: number, lng: number): POI => ({ id, name, category: 'transport', coordinate: { lat, lng } });
const PAKET: Record<string, POI[]> = {
  badung_denpasar: [poi('b1', 'Pantai Kuta', -8.718, 115.168)],
  kota_bogor: [poi('k1', 'Stasiun Bogor', -6.5951, 106.7906), poi('k2', 'Stasiun Bogor Paledang', -6.5998, 106.7934)],
};
const muat = async (w: string) => { if (!PAKET[w]) throw new Error('tidak ada'); return PAKET[w]; };
const BALI = { lat: -8.6137, lng: 115.1795 };

describe('cari tempat di wilayah pilot lain (M-F105)', () => {
  it('dari Bali, Stasiun Bogor ketemu di paket Kota Bogor', async () => {
    const r = await cariDiWilayahLain('Stasiun Bogor', BALI, 'badung_denpasar', ['badung_denpasar', 'kota_bogor'], muat);
    expect(r.map((p) => p.name)).toEqual(['Stasiun Bogor', 'Stasiun Bogor Paledang']);
  });
  it('wilayah sendiri tidak dicari dua kali; paket yang gagal dimuat dilewati', async () => {
    const r = await cariDiWilayahLain('Pantai Kuta', BALI, 'badung_denpasar', ['badung_denpasar', 'kota_bogor', 'tidak_ada'], muat);
    expect(r).toEqual([]);
  });
  it('mapStore memakai pencarian wilayah lain bila hasil lokal kurang dari 3', () => {
    const src = readFileSync('src/stores/mapStore.ts', 'utf8');
    expect(src).toMatch(/cariDiWilayahLain\(/);
    expect(src).toMatch(/local\.length < 3/);
  });
});
