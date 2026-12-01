import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-F100: on a laptop or projector 768 px tall the Beranda sheet showed the Misi/Hari beruntun/Peringkat cards first and
// the air-quality card sat under the bottom navigation. The air reading is the point of Beranda, so it comes first.
describe('Beranda: kartu kualitas udara di atas kartu Misi', () => {
  const src = readFileSync('src/pages/HomePage.tsx', 'utf8');
  const sheet = src.slice(src.indexOf('BOTTOM SHEET (non-tracking)'));
  it('di lembar bawah tanpa tujuan, AQICard muncul sebelum HomeStatCards', () => {
    const aqi = sheet.indexOf('<AQICard');
    const stat = sheet.indexOf('<HomeStatCards');
    expect(aqi).toBeGreaterThan(0);
    expect(stat).toBeGreaterThan(0);
    expect(aqi).toBeLessThan(stat);
  });
});
