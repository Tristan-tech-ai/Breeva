import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { barisSumber, jamData, sumberSingkat } from '../src/lib/sumberKartu';

// M-D55: the Beranda air card names its source and the hour of its data without being opened
describe('air card source line (M-D55)', () => {
  it('names each layer source in plain words', () => {
    expect(sumberSingkat(5)).toBe('Model Breeva per ruas');
    expect(sumberSingkat(6)).toBe('Udara latar kab/kota');
    expect(sumberSingkat(3)).toBe('Stasiun WAQI');
    expect(sumberSingkat(undefined)).toBe('Model Breeva');
  });
  it('writes the data hour in the area clock with its zone', () => {
    expect(jamData('2026-12-02T03:20:00Z', 7)).toBe('data 10.20 WIB');
    expect(jamData('2026-12-02T03:20:00Z', 8)).toBe('data 11.20 WITA');
    expect(jamData('bukan waktu', 7)).toBeNull();
    expect(barisSumber(5, '2026-12-02T03:20:00Z', 7)).toBe('Model Breeva per ruas · data 10.20 WIB');
    expect(barisSumber(6, null, 7)).toBe('Udara latar kab/kota');
  });
  it('the card shows the line at a glance unless the old-data warning is shown', () => {
    const c = readFileSync('src/components/features/AQICard.tsx', 'utf8');
    expect(c).toContain('data-sumber-kartu');
    expect(c.indexOf('data-sumber-kartu')).toBeLessThan(c.indexOf('Detail / Expert'));
  });
});
