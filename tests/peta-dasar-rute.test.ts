import { describe, expect, it } from 'vitest';
import { petaDasarMenunggu } from '../src/lib/field/firstDraw';
import { FIELD_REGIONS } from '../src/lib/field/source';
import { bolehRuteNasional } from '../src/lib/nasional/ruteNasional';

// M-F04 (uji Chrome 30 Nov): /peta?rute= from Tabanan to Kuta stayed white for 75 s
describe('base map with a route link (M-F04)', () => {
  it('waits for the field only when the link starts inside a static-field region', () => {
    expect(petaDasarMenunggu({ lat: -8.6705, lng: 115.2126 }, FIELD_REGIONS)).toBe(true); // Denpasar
    expect(petaDasarMenunggu({ lat: -6.595, lng: 106.797 }, FIELD_REGIONS)).toBe(true); // Kota Bogor
    expect(petaDasarMenunggu({ lat: -8.54, lng: 115.125 }, FIELD_REGIONS)).toBe(false); // Tabanan kota
    expect(petaDasarMenunggu({ lat: -6.2, lng: 106.8 }, FIELD_REGIONS)).toBe(false); // Jakarta
  });

  it('a refused trip still has a reason to show on the map', () => {
    const r = bolehRuteNasional({ lat: -8.54, lng: 115.125 }, { lat: -8.54 + 0.3, lng: 115.125 }, 'walk');
    expect(r.boleh).toBe(false);
    if (!r.boleh) expect(r.alasan.length).toBeGreaterThan(40);
  });
});
