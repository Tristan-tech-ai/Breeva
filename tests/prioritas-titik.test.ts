import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catatanTitik, labelBatang, tanggalPendek, type DaftarPrioritas } from '../src/lib/prioritas';

// M-F27 (alur juri 1 Des): /pantau Kota Bogor put SLB Bina Mandiri first with 118,4 µg/m³ (the next 47,1) because its
// OpenStreetMap point lies 1 m from a trunk road's centre line, and the cards said "10% ruas" for a quantile over facilities.
const bogor = JSON.parse(readFileSync('public/data/prioritas/kota_bogor.json', 'utf8')) as DaftarPrioritas;
const byName = (n: string) => bogor.fasilitas.find((f) => f.nama === n)!;

describe('coarse map points in the priority list (M-F27)', () => {
  it('flags a point in the carriageway and a point rounded to 3 decimals, not a precise one', () => {
    // M-D07: the list computes a point on the carriageway at its edge and says so
    expect(catatanTitik(byName('SLB Bina Mandiri'))).toMatch(/badan jalan; dihitung dari tepi jalan/);
    expect(byName('SLB Bina Mandiri').geser_m).toBeGreaterThan(0);
    expect(catatanTitik(byName('SD Regina Pacis'))).toMatch(/dibulatkan/); // -6.593, 106.797
    expect(catatanTitik(byName('B Klinik Pratama Clinic'))).toBeNull(); // 7 decimals, 23 m from the road
    expect(catatanTitik({ lat: -6.5605907, lon: 106.7883526, d_ramai_m: 4 })).toBeNull();
    expect(catatanTitik({ lat: -6.562200000000001, lon: 106.8006, d_ramai_m: 3 })).toMatch(/tengah jalan/); // as stored in the JSON
  });

  it('marks the bar label at its start, where the chart does not truncate', () => {
    expect(labelBatang(byName('SLB Bina Mandiri'))).toBe('* SLB Bina Mandiri');
    expect(labelBatang(byName('B Klinik Pratama Clinic'))).toBe('B Klinik Pratama Clinic');
  });

  it('a minority of the list is flagged, and the summary is a quantile over facilities', () => {
    const n = bogor.fasilitas.filter((f) => catatanTitik(f)).length;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(bogor.fasilitas.length / 4);
    const asap = bogor.fasilitas.map((f) => f.no2_lalin).sort((a, b) => a - b);
    expect(asap[Math.floor((asap.length - 1) * 0.5)]).toBeCloseTo(bogor.ringkasan.asap_median!, 0);
  });

  it('names the example school day and no longer calls facilities "ruas" on /pantau', () => {
    expect(tanggalPendek('2026-11-23')).toMatch(/^23 Nov/);
    const src = readFileSync('src/pages/PantauPage.tsx', 'utf8');
    expect(src).not.toMatch(/10% ruas di atas/);
    expect(src).toMatch(/10% fasilitas di atas/);
    expect(src).toMatch(/labelBatang\(f\)/);
  });
});
