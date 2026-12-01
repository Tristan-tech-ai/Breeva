import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bisaPolutan, tersediaDiPeta } from '../src/lib/field/tersedia';
import { PM25_PER_NOX, warnaNasional } from '../src/lib/nasional/warnaNasional';
import { trafficColor } from '../src/lib/roadColors';
import { pm25Category } from '../src/lib/ispu';

describe('pilihan yang benar-benar bisa digambar /peta', () => {
  it('di luar pilot (M-F103) asap dan udara total dihitung di HP; NO2 total dari latar CAMS (M-D13); harga hirup mati (uji 1 Des gagal)', () => {
    const t = tersediaDiPeta(true, true);
    expect([...t.mode].sort()).toEqual(['total', 'traffic']);
    expect([...t.polutan].sort()).toEqual(['aqi', 'no2', 'pm25']);
    expect(bisaPolutan(t, 'no2', 'traffic')).toBe(true);
    expect(bisaPolutan(t, 'no2', 'total')).toBe(true); // M-D13: NO2 background per kab/kota from CAMS
    expect(t.alasan).toMatch(/belum bisa divalidasi, tidak ada sensor NO₂/);
    expect(bisaPolutan(t, 'pm25', 'total')).toBe(true);
    expect(bisaPolutan(t, 'o3', 'traffic')).toBe(false);
    expect(t.alasan).toMatch(/dihitung di HP/);
    expect(t.alasan).toMatch(/indikatif/);
    expect(t.alasan).toMatch(/Harga hirup belum/);
    expect(t.alasan).toMatch(/O₃ dan PM₁₀ belum dihitung per jalan di wilayah mana pun/);
  });
  it('di dalam pilot O3 dan PM10 nonaktif karena medan tidak menghitungnya', () => {
    const t = tersediaDiPeta(true, false);
    expect(t.polutan.has('o3')).toBe(false);
    expect(t.polutan.has('pm10')).toBe(false);
    expect(t.polutan.has('pm25')).toBe(true);
    expect(t.mode.has('harga')).toBe(true);
    expect(bisaPolutan(t, 'no2', 'total')).toBe(true);
    expect(t.alasan).toMatch(/O₃ dan PM₁₀/);
  });
  it('tanpa medan statis semua pilihan tetap', () => {
    expect(tersediaDiPeta(false, true).polutan.size).toBe(5);
  });
  it('objek yang sama untuk masukan yang sama', () => {
    expect(tersediaDiPeta(true, true)).toBe(tersediaDiPeta(true, true));
  });
});

describe('warna ruas di luar pilot per mode (M-F103)', () => {
  it('asap kendaraan: NO2 = NOx, PM2,5 = PM2,5 primer knalpot', () => {
    expect(warnaNasional('no2', 'traffic', 40)).toBe(trafficColor('no2', 40));
    expect(warnaNasional('aqi', 'traffic', 40)).toBe(trafficColor('no2', 40));
    expect(warnaNasional('pm25', 'traffic', 40)).toBe(trafficColor('pm25', 40 * PM25_PER_NOX));
    expect(PM25_PER_NOX).toBeCloseTo(0.08 / 1.2, 10);
  });
  it('udara total = latar kab/kota + PM2,5 knalpot; tanpa latar tidak digambar', () => {
    expect(warnaNasional('aqi', 'total', 30, 40)).toBe(pm25Category(40 + 30 * PM25_PER_NOX).color);
    expect(warnaNasional('aqi', 'total', 30, null)).toBeNull();
  });
  it('harga hirup tidak digambar di luar pilot', () => {
    expect(warnaNasional('aqi', 'harga', 30, 40)).toBeNull();
  });
});

describe('Beranda: panel lapisan mengikuti peta yang digeser (M-F102)', () => {
  const src = readFileSync('src/pages/HomePage.tsx', 'utf8');
  it('pusat pandang dari onViewChange, bukan pusat toko yang tidak ikut digeser', () => {
    expect(src).toMatch(/onViewChange=\{onViewChange\}/);
    expect(src).toMatch(/tersediaDiPeta\(FIELD_STATIC, FIELD_STATIC && !wilayahPandang\)/);
    expect(src).not.toMatch(/tersediaDiPeta\(FIELD_STATIC, FIELD_STATIC && !fieldRegionOf\(center\)\)/);
  });
});

describe('/peta: tombol polutan memakai aturan yang sama dengan panel (M-F103)', () => {
  it('NO2 nonaktif saat Udara total di luar pilot', () => {
    const src = readFileSync('src/pages/ExploreMapPage.tsx', 'utf8');
    expect(src).toMatch(/disabled=\{!bisaPolutan\(tersedia, p\.id, roadDisplayMode\)\}/);
    expect(src).not.toMatch(/disabled=\{!tersedia\.polutan\.has\(p\.id\)\}/);
  });
});
