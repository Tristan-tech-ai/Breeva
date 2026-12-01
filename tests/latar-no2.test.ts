import { describe, expect, it } from 'vitest';
import { latarNo2File, no2Sini } from '../src/lib/nasional/latar';
import { warnaNasional } from '../src/lib/nasional/warnaNasional';
import { lerpColor, TOTAL_STOPS } from '../src/lib/roadColors';

// M-D13: outside the pilots NO2 'Udara total' = the kab/kota CAMS NO2 background plus the exhaust NOx (as NO2 mass, as the
// pilot field counts it), indicative; no open NO2 sensor exists to correct or test the background.
describe('national NO2 background (M-D13)', () => {
  const centres = [{ slug: 'kota-bandung', lon: 107.61, lat: -6.92 }, { slug: 'kota-palu', lon: 119.87, lat: -0.9 }];
  const cams = { hours: ['2026-12-02T01:00Z', '2026-12-02T02:00Z'], series: [[21.34, 25.06], [null, 3.2]] };
  const f = latarNo2File(centres, cams, new Date('2026-12-02T01:20:00Z'));

  it('keeps one series per kab/kota, rounded to one decimal, null where CAMS has none', () => {
    expect(f.format).toBe('latar_no2_nasional');
    expect(f.wilayah['kota-bandung']).toEqual([21.3, 25.1]);
    expect(f.wilayah['kota-palu']).toEqual([null, 3.2]);
    expect(f.sumber).toMatch(/tanpa koreksi sensor/);
  });

  it('reads the hour closest to now', () => {
    expect(no2Sini(f, 'kota-bandung', Date.parse('2026-12-02T01:10:00Z'))).toBe(21.3);
    expect(no2Sini(f, 'kota-bandung', Date.parse('2026-12-02T02:40:00Z'))).toBe(25.1);
    expect(no2Sini(f, 'kota-palu', Date.parse('2026-12-02T01:10:00Z'))).toBeNull();
    expect(no2Sini(null, 'kota-bandung')).toBeNull();
    expect(no2Sini(f, 'tidak-ada')).toBeNull();
  });

  it('colours NO2 total as background plus exhaust on the NO2 total scale, nothing before the background arrives', () => {
    expect(warnaNasional('no2', 'total', 15, 25)).toBe(warnaNasional('no2', 'total', 15, 25, undefined));
    expect(warnaNasional('no2', 'total', 15, 25, null)).toBeNull();
    expect(warnaNasional('no2', 'total', 15, null, 25)).toBe(lerpColor(TOTAL_STOPS.no2, 40));
    // PM2.5 total still reads the PM2.5 background, not the NO2 one
    expect(warnaNasional('pm25', 'total', 15, null, 25)).toBeNull();
    // the exhaust view does not change
    expect(warnaNasional('no2', 'traffic', 15, null, 25)).toBe(warnaNasional('no2', 'traffic', 15));
  });
});
