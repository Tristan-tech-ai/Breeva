import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// M-F14 (uji ponsel 30 Nov): result names were cut to one line ("Pantai Kuta, ...", "Mandiri ATM ...") beside the distance
describe('search results readable on a phone (M-F14)', () => {
  const src = readFileSync('src/components/map/SearchBar.tsx', 'utf8');
  it('names may take three lines instead of being cut to one', () => {
    const nama = src.slice(src.indexOf('data-nama-hasil') - 200, src.indexOf('data-nama-hasil'));
    expect(nama).toMatch(/line-clamp-3/);
    expect(nama).not.toMatch(/\btruncate\b/);
  });
  it('the distance column is narrow, may wrap, and writes Indonesian numbers', () => {
    const jarak = src.slice(src.indexOf('data-jarak-hasil') - 200, src.indexOf('data-jarak-hasil') + 400);
    expect(jarak).toMatch(/max-w-\[4\.75rem\]/);
    expect(jarak).not.toMatch(/whitespace-nowrap/);
    expect(jarak).toMatch(/toLocaleString\('id-ID'/);
  });
});
