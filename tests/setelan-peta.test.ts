import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bacaSetelan, SETELAN_AWAL, simpanSebagian, simpanSetelan } from '../src/lib/setelanPeta';

const toko = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };

describe('setelan isi peta Beranda tersimpan (M-F117)', () => {
  it('yang dipilih kembali sama sesudah dibaca ulang', () => {
    const s = toko();
    const v = { ...SETELAN_AWAL, sensor: true, api: true, gaya: 'satellite' as const, polutan: 'pm25' as const, mode: 'total' as const, tempat: false };
    simpanSetelan(v, s);
    expect(bacaSetelan(s)).toEqual(v);
  });
  it('tanpa simpanan, rusak, atau nilai asing: bawaan untuk bagian itu saja', () => {
    expect(bacaSetelan(toko())).toEqual(SETELAN_AWAL);
    const s = toko();
    s.setItem('breeva-setelan-peta', '{rusak');
    expect(bacaSetelan(s)).toEqual(SETELAN_AWAL);
    s.setItem('breeva-setelan-peta', JSON.stringify({ sensor: true, polutan: 'xyz', gaya: 42 }));
    expect(bacaSetelan(s)).toEqual({ ...SETELAN_AWAL, sensor: true });
    expect(bacaSetelan(null)).toEqual(SETELAN_AWAL);
  });
  it('HomePage membaca setelan awal dan menyimpan setiap perubahan', () => {
    const src = readFileSync('src/pages/HomePage.tsx', 'utf8');
    expect(src).toMatch(/useState\(\(\) => bacaSetelan\(\)\)/);
    expect(src).toMatch(/useState\(setelanAwal\.sensor\)/);
    expect(src).toMatch(/simpanSetelan\(\{ overlay: showAQIOverlay/);
  });
});

describe('/peta berbagi jenis polusi dan tampilan dengan Beranda (M-F117)', () => {
  it('simpanSebagian hanya mengganti bagian yang diberikan', () => {
    const s = toko();
    simpanSetelan({ ...SETELAN_AWAL, sensor: true }, s);
    simpanSebagian({ mode: 'total', polutan: 'pm25' }, s);
    expect(bacaSetelan(s)).toEqual({ ...SETELAN_AWAL, sensor: true, mode: 'total', polutan: 'pm25' });
  });
  it('ExploreMapPage membaca dan menyimpan pilihan', () => {
    const src = readFileSync('src/pages/ExploreMapPage.tsx', 'utf8');
    expect(src).toMatch(/useState<PollutantType>\(setelanAwal\.polutan\)/);
    expect(src).toMatch(/simpanSebagian\(\{ polutan: pollutantPilih, mode: modePilih \}\)/);
  });
});
