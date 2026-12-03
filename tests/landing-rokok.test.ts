import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// M-D256 (Tristan 3 Dec): the Masalah section shows the air near Kota Bogor as cigarettes a day (Berkeley Earth rule of thumb:
// PM2.5 22 µg/m³ over a day ~ 1 cigarette). Daily means May-Oct 2026: Sentul City 30.9, Cibinong 52.2 (bogor_stasiun_2026-11-17).
describe('M-D256 cigarette equivalence on the landing page', () => {
  const src = readFileSync('src/pages/LandingPage.tsx', 'utf8');
  it('the range follows from the two stations and the 22 µg/m³ rule', () => {
    const r = (x: number) => (Math.round((x / 22) * 10) / 10).toFixed(1).replace('.', ',');
    expect(r(30.9)).toBe('1,4');
    expect(r(52.2)).toBe('2,4');
    expect(src).toContain(`['${r(30.9)}–${r(52.2)}', 'batang rokok sehari: udara stasiun terdekat Kota Bogor']`);
  });
  it('names its source and that Kota Bogor itself has no station', () => {
    expect(src).toContain('Berkeley Earth, PM2,5 22 µg/m³ sehari setara 1 batang');
    expect(src).toContain('Kota Bogor sendiri belum punya stasiun');
  });
});
