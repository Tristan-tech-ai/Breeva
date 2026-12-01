import { describe, expect, it } from 'vitest';
import { bacaanLatar, kabKotaUntukBacaan, LATAR_LAYER_SOURCE, offsetProvinsi } from '../src/lib/nasional/bacaanLatar';
import type { KabKota } from '../src/lib/nasional/kabkota';
import type { LatarFile } from '../src/lib/nasional/latar';

const bandung: KabKota = { slug: 'kota-bandung', nama: 'Kota Bandung', provinsi: 'Jawa Barat', iso: 'ID-JB', lon: 107.61, lat: -6.92, bbox: [107.54, -6.97, 107.74, -6.84] };
const makassar: KabKota = { slug: 'kota-makassar', nama: 'Kota Makassar', provinsi: 'Sulawesi Selatan', iso: 'ID-SN', lon: 119.43, lat: -5.14, bbox: [119.37, -5.23, 119.53, -5.05] };
const semua = [bandung, makassar];
const jam = ['2026-12-02T01:00Z', '2026-12-02T02:00Z', '2026-12-02T03:00Z'];
const latar = {
  format: 'latar_nasional', updated_at: '2026-12-02T01:23:00Z', hours: jam,
  wilayah: { 'kota-bandung': { t: 'terkalibrasi', s: 0, f: 1, v: [140, 145.2, 150] }, 'kota-makassar': { t: 'terukur', s: 2, f: 1, v: [null, 18.4, 20] } },
} as unknown as LatarFile;
const sekarang = Date.parse('2026-12-02T02:10Z');

describe('M-D06: the value card outside the field regions reads the kab/kota background', () => {
  it('reads the kab/kota of the point for the hour closest to now, the number /pantau shows', () => {
    const r = bacaanLatar(semua, latar, { lat: -6.9, lng: 107.6 }, sekarang)!;
    expect(r.pm25).toBe(145.2);
    expect(r.layer_source).toBe(LATAR_LAYER_SOURCE);
    expect(r.wilayah_nama).toBe('Kota Bandung');
    // calibrated within 150 km but without a sensor within 25 km is still indicative, as on /pantau
    expect(r.tingkat_latar).toBe('indikatif');
    expect(r.utc_offset_h).toBe(7);
    expect(r.timestamp).toBe('2026-12-02T02:00:00.000Z');
    expect(r.aqi).toBeGreaterThan(150);
  });

  it('names a kab/kota with a sensor within 25 km "terukur" and keeps its own clock (WITA)', () => {
    const r = bacaanLatar(semua, latar, { lat: -5.14, lng: 119.42 }, sekarang)!;
    expect(r.tingkat_latar).toBe('terukur');
    expect(r.utc_offset_h).toBe(8);
  });

  it('gives nothing for an hour without a value, so the old API answers', () => {
    expect(bacaanLatar(semua, latar, { lat: -5.14, lng: 119.42 }, Date.parse('2026-12-02T01:00Z'))).toBeNull();
  });

  it('gives nothing far outside every kab/kota (Singapore) or without the file', () => {
    expect(kabKotaUntukBacaan(semua, { lat: 1.35, lng: 103.82 })).toBeNull();
    expect(bacaanLatar(semua, latar, { lat: 1.35, lng: 103.82 }, sekarang)).toBeNull();
    expect(bacaanLatar(semua, null, { lat: -6.9, lng: 107.6 }, sekarang)).toBeNull();
    expect(bacaanLatar([], latar, { lat: -6.9, lng: 107.6 }, sekarang)).toBeNull();
  });

  it('keeps a point just off the coast with the nearest kab/kota', () => {
    expect(kabKotaUntukBacaan(semua, { lat: -5.14, lng: 119.33 })?.slug).toBe('kota-makassar');
  });

  it('maps provinces to WIB, WITA and WIT', () => {
    expect(offsetProvinsi('ID-JB')).toBe(7);
    expect(offsetProvinsi('ID-BA')).toBe(8);
    expect(offsetProvinsi('ID-KI')).toBe(8);
    expect(offsetProvinsi('ID-KB')).toBe(7);
    expect(offsetProvinsi('ID-PA')).toBe(9);
    expect(offsetProvinsi('ID-MU')).toBe(9);
  });
});
