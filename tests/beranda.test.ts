import { describe, expect, it } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { berandaAngka, publishedLast24 } from '../src/lib/beranda';
import LandingPage from '../src/pages/LandingPage';
import { CONTOH_JALAN, tambahMenit, teksUmur } from '../src/lib/landingContoh';

const now = new Date('2026-11-25T10:30:00Z');
const runs = (n: number, failAt: number[] = []) => ({ runs: Array.from({ length: n }, (_, i) => {
  const t = new Date(now.getTime() - (i + 1) * 3_600_000);
  const id = `${t.getUTCFullYear()}${String(t.getUTCMonth() + 1).padStart(2, '0')}${String(t.getUTCDate()).padStart(2, '0')}${String(t.getUTCHours()).padStart(2, '0')}`;
  return { run: id, ok: !failAt.includes(i) };
}) });

describe('landing at / (N-02)', () => {
  it('counts only published runs of the last 24 hours', () => {
    expect(publishedLast24(runs(30), now)).toBe(24);
    expect(publishedLast24(runs(30, [0, 5]), now)).toBe(22);
    expect(publishedLast24(null, now)).toBeNull();
  });
  it('sums sensors, takes the weakest region and the national fire count', () => {
    expect(berandaAngka([{ sensors_used: 23 }, { sensors_used: 0 }], [runs(24), runs(24, [3])], { n: 1385 }, now)).toEqual({ sensor: 23, titikApi: 1385, jamTerbit: 23, petaDiperbarui: null, apiDiperbarui: null });
    expect(berandaAngka([null], [null], null, now)).toEqual({ sensor: null, titikApi: null, jamTerbit: null, petaDiperbarui: null, apiDiperbarui: null });
  });
  it('the 3D landing carries the real numbers, the three doors and no invented route example', () => {
    const html = renderToStaticMarkup(h(MemoryRouter, null, h(LandingPage)));
    for (const t of ['sensor warga aktif', 'titik api, 24 jam', 'jam peta terbit', '90,7%', '−76% asap', 'Satu Peta']) expect(html).toContain(t);
    for (const href of ['href="/peta"', 'href="/prioritas"', 'href="/pantau"', 'href="/pemerintah"']) expect(html).toContain(href);
    for (const gone of ['AQI 142', 'Tanya Vayu', '8 kota', 'twitter.com']) expect(html).not.toContain(gone);
    // M-D256 (Tristan 3 Dec): cigarettes only with their source (the old unsourced 'AQI 142 setara rokok' stays out)
    if (html.includes('rokok')) expect(html).toContain('Berkeley Earth');
  });
  it('M-D45: the update times come from the newest manifest and the fire file', () => {
    const a = berandaAngka([{ sensors_used: 23, computed_at: '2026-11-25T09:25:00Z' }, { sensors_used: 0, computed_at: '2026-11-25T10:21:00Z' }, { computed_at: 'x' }], [runs(24)], { n: 9, updated_at: '2026-11-25T08:30:00Z' }, now);
    expect(a.petaDiperbarui).toBe('2026-11-25T10:21:00.000Z');
    expect(a.apiDiperbarui).toBe('2026-11-25T08:30:00Z');
    expect(teksUmur(a.petaDiperbarui, now)).toBe('diperbarui 9 menit lalu');
    expect(teksUmur(a.apiDiperbarui, now)).toBe('diperbarui 2 jam lalu');
    expect(teksUmur(null, now)).toBeNull();
    expect(teksUmur('2026-11-25T10:40:00Z', now)).toBe('diperbarui baru saja');
  });
  it('M-D45: equal minutes are never called longer (Tristan 2 Des: both 36 menit, one said longer)', () => {
    expect(tambahMenit(36, 36)).toBe('sama cepat');
    expect(tambahMenit(36, 36.4)).toBe('sama cepat');
    expect(tambahMenit(28, 31)).toBe('+3 menit');
    expect(tambahMenit(28, 27)).toBe('sama cepat');
  });
  it('M-D45: the landing shows the Bogor example, sources with age, and links straight into the demo', () => {
    const html = renderToStaticMarkup(h(MemoryRouter, null, h(LandingPage)));
    for (const t of ['Tegallega', 'Tugu Kujang', '+3 menit', '+5 menit', '−77% asap', 'Sindang Barang', '340 m', 'Sumber: sensor warga OpenAQ', 'Pemda: titik sensor berikutnya', 'Coba Sendiri']) expect(html).toContain(t);
    for (const href of ['href="/sensor/titik?wilayah=', 'href="/prioritas?wilayah=', 'href="/status"', 'href="/validasi"', `href="${CONTOH_JALAN.tautan}"`, 'moda=motor&amp;berangkat=06:45']) expect(html).toContain(href);
    for (const gone of ['kurang dari 1 menit lebih lama', 'Denpasar, breeva.site 27 Nov', 'tambah 5 menit', 'Tiap langkah berarti', 'titik api dan angin<']) expect(html).not.toContain(gone);
  });
});
