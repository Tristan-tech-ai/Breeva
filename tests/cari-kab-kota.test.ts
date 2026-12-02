import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cariKabKota } from '../src/lib/nasional/kabkota';

// M-D39 (Tristan 2 Des): /sensor/titik finds a kab/kota by typing, with the same search as /pantau.
const daftar = [
  { slug: 'kabupaten-badung', nama: 'Kabupaten Badung', provinsi: 'Bali' },
  { slug: 'kota-balikpapan', nama: 'Kota Balikpapan', provinsi: 'Kalimantan Timur' },
  { slug: 'kabupaten-balangan', nama: 'Kabupaten Balangan', provinsi: 'Kalimantan Selatan' },
  { slug: 'kota-bogor', nama: 'Kota Bogor', provinsi: 'Jawa Barat' },
  { slug: 'kabupaten-bogor', nama: 'Kabupaten Bogor', provinsi: 'Jawa Barat' },
];

describe('typed kab/kota search on /sensor/titik (M-D39)', () => {
  it('finds by name start first, then by province, as /pantau', () => {
    expect(cariKabKota(daftar, 'bal').map((k) => k.slug)).toEqual(['kabupaten-balangan', 'kota-balikpapan', 'kabupaten-badung']);
    expect(cariKabKota(daftar, 'bogor').map((k) => k.slug)).toEqual(['kabupaten-bogor', 'kota-bogor']);
    expect(cariKabKota(daftar, '  ')).toEqual([]);
  });

  it('the page uses the search box, not the long drop-down', () => {
    const s = readFileSync('src/pages/SensorTitikPage.tsx', 'utf8');
    expect(s).toContain('<CariKabKota');
    expect(s).not.toContain('<select');
  });
});
