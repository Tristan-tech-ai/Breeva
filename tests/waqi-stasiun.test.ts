import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { galatToken, uidStasiun } from '../api/vayu/_waqiUid';

describe('stasiun WAQI yang diketuk (M-F112)', () => {
  it('uid negatif dari daftar WAQI diterima (Banyuwangi -2638990), nol dan bukan angka ditolak', () => {
    expect(uidStasiun('-2638990')).toBe(-2638990);
    expect(uidStasiun('8665')).toBe(8665);
    expect(uidStasiun(['-519112'])).toBe(-519112);
    expect(uidStasiun('0')).toBeNull();
    expect(uidStasiun('abc')).toBeNull();
    expect(uidStasiun('1.5')).toBeNull();
    expect(uidStasiun(undefined)).toBeNull();
  });
  it('galat stasiun tidak mengistirahatkan token; galat kunci/kuota mengistirahatkan', () => {
    expect(galatToken('Unknown station')).toBe(false);
    expect(galatToken('Invalid key')).toBe(true);
    expect(galatToken('Over quota')).toBe(true);
    expect(galatToken(undefined)).toBe(false);
  });
  it('popup tidak lagi "Data stasiun tidak bisa dimuat"; sejak T12-108 hanya nama stasiun dari daftar', () => {
    const src = readFileSync('src/components/map/AQIStationLayer.tsx', 'utf8');
    expect(src).not.toMatch(/Data stasiun tidak bisa dimuat/);
    expect(src.match(/titikStasiunHtml\(s\)/g)?.length).toBe(1);
    const api = readFileSync('api/vayu/waqi-feed.ts', 'utf8');
    expect(api).toMatch(/uidStasiun\(req\.query\.uid\)/);
    expect(api).not.toMatch(/uid <= 0/);
  });
});
