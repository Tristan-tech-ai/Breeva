import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bisaPulih, kunciGulir, perluGulirAtas } from '../src/lib/gulir';

// M-F31 (alur juri Dinas, 1 Des): "Rute ke sini" from a scrolled /prioritas list opened /peta at 1.177 px, map off screen.
describe('a new page opens at its top (M-F31)', () => {
  it('scrolls up on a link to another path, not on Back, not on the first load, not on a query change', () => {
    expect(perluGulirAtas('/prioritas', '/peta', 'PUSH')).toBe(true);
    expect(perluGulirAtas('/pantau/kota-bogor', '/prioritas', 'REPLACE')).toBe(true);
    expect(perluGulirAtas('/peta', '/prioritas', 'POP')).toBe(false); // Back keeps the browser's position
    expect(perluGulirAtas(null, '/peta', 'PUSH')).toBe(false); // first render
    expect(perluGulirAtas('/peta', '/peta', 'PUSH')).toBe(false); // ?rute= or #anchor on the same page
  });

  it('is mounted once inside the router', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toMatch(/<BrowserRouter>\s*<GulirKeAtas \/>/);
    expect(app.match(/<GulirKeAtas \/>/g)?.length).toBe(1);
  });
});

describe('Kembali memulihkan posisi gulir (M-F114)', () => {
  it('memulihkan bila halaman sudah cukup tinggi', () => {
    expect(bisaPulih(2383, 40000, 915)).toBe(true);
    expect(bisaPulih(2383, 1500, 915)).toBe(false);
    expect(bisaPulih(0, 40000, 915)).toBe(false);
    expect(kunciGulir('abc')).toBe('breeva-gulir:abc');
  });
  it('GulirKeAtas menyimpan posisi tiap entri dan memulihkannya saat POP', () => {
    const src = readFileSync('src/components/GulirKeAtas.tsx', 'utf8');
    expect(src).toMatch(/sessionStorage\.setItem\(kunciGulir\(key\)/);
    expect(src).toMatch(/String\(jenis\) !== 'POP'/);
    // a late scroll event of the previous page (clamped to the new, shorter page) is not stored under the old entry
    expect(src).toMatch(/if \(kunciAktif\.current !== key\) return;/);
  });
});
