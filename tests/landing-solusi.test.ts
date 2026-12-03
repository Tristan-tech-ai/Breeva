import { describe, expect, it } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import LandingPage from '../src/pages/LandingPage';

// T12-109..111 (Tristan and Christian, rehearsal 3 Dec 19.18): the Masalah card "3 stasiun untuk 60.961 ruas jalan" named no
// place; "32 stasiun per jam" did not say what was counted; the Solusi said "data terbuka", which is how, not a solution.
describe('landing Masalah and Solusi in plain words (T12-109..111)', () => {
  const html = renderToStaticMarkup(h(MemoryRouter, null, h(LandingPage)));
  it('the station card names its place and says what is missing', () => {
    expect(html).toContain('alat ukur udara aktif di dalam Kota Bogor, untuk 19.362 ruas jalan');
    expect(html).not.toContain('stasiun untuk 60.961 ruas jalan');
    expect(html).toContain('32 stasiun dan sensor yang mencatat PM2,5 setiap jam, 3.359 hari pengukuran');
  });
  it('the solution is four things a listener understands, not the method', () => {
    for (const t of ['Jalan mana yang berasap', 'Rute paling sedikit asap', 'Jam berangkat sekolah', 'Titik buta untuk pemerintah']) expect(html).toContain(t);
    expect(html).not.toContain('Rute di ponsel');
    expect(html).not.toMatch(/data terbuka/i);
    expect(html).toContain('bisa tanpa internet setelah wilayahnya disimpan');
    expect(html).toContain('paling banyak mengurangi titik buta');
  });
});
