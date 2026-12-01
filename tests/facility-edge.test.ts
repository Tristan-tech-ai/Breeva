import { describe, expect, it } from 'vitest';
import { indeksJalan, keTepiJalan } from '../scripts/field/facility-edge';

const M_LAT = 110574;
// an east-west road 14 m wide through lat -6.6
const lat0 = -6.6;
const jalan = [{ coords: [[106.79, lat0], [106.80, lat0]], width: 14 }, { coords: [[106.79, lat0 + 0.0009], [106.80, lat0 + 0.0009]], width: null }];
const idx = indeksJalan(jalan);

describe('M-D07: facility points on the carriageway move to its edge', () => {
  it('a point 1 m from the centreline moves to 7 m (half of 14 m), on its own side', () => {
    const r = keTepiJalan({ lat: lat0 + 1 / M_LAT, lon: 106.795 }, idx);
    expect(r.dM).toBeCloseTo(1, 1);
    expect(r.setengahM).toBe(7);
    const baruM = (r.lat - lat0) * M_LAT;
    expect(baruM).toBeCloseTo(7, 1);
    expect(r.lon).toBeCloseTo(106.795, 6);
    const selatan = keTepiJalan({ lat: lat0 - 2 / M_LAT, lon: 106.795 }, idx);
    expect((selatan.lat - lat0) * M_LAT).toBeCloseTo(-7, 1);
  });

  it('a point exactly on the line still moves to the edge', () => {
    const r = keTepiJalan({ lat: lat0, lon: 106.795 }, idx);
    expect(Math.abs((r.lat - lat0) * M_LAT)).toBeCloseTo(7, 1);
    expect(r.geserM).toBeCloseTo(7, 1);
  });

  it('a point beyond the carriageway edge is unchanged', () => {
    const p = { lat: lat0 + 20 / M_LAT, lon: 106.795 };
    const r = keTepiJalan(p, idx);
    expect(r.geserM).toBe(0);
    expect(r).toMatchObject(p);
  });

  it('a road without a width counts as 4 m', () => {
    const r = keTepiJalan({ lat: lat0 + 0.0009 + 1 / M_LAT, lon: 106.795 }, idx);
    expect(r.setengahM).toBe(2);
    expect((r.lat - (lat0 + 0.0009)) * M_LAT).toBeCloseTo(2, 1);
  });

  it('a point with no road near it is unchanged', () => {
    const p = { lat: -6.7, lon: 106.9 };
    expect(keTepiJalan(p, idx)).toMatchObject({ ...p, geserM: 0 });
  });
});
