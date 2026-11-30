import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { penandaPrakiraan } from '../src/lib/field/prakiraanPeta';

// M-F44 (lapisan Beranda, 1 Des): with 07.00 chosen and the panel closed, the map did not say it showed a forecast.
describe('forecast marker on the home map (M-F44)', () => {
  const pilihan = [{ ahead: 1, label: '+1 jam (03.00)' }, { ahead: 5, label: '07.00' }];
  it('names the chosen hour, nothing for now', () => {
    expect(penandaPrakiraan(pilihan, 5)).toBe('Prakiraan 07.00');
    expect(penandaPrakiraan(pilihan, 1)).toBe('Prakiraan +1 jam (03.00)');
    expect(penandaPrakiraan(pilihan, 0)).toBeNull();
    expect(penandaPrakiraan(undefined, 3)).toBe('Prakiraan +3 jam');
  });
  it('the home page shows it and a tap returns to now', () => {
    const s = readFileSync('src/pages/HomePage.tsx', 'utf8');
    expect(s).toMatch(/penandaPrakiraan\(opsiPrakiraan, forecastHour\)/);
    expect(s).toMatch(/onClick=\{\(\) => setForecastHour\(0\)\} data-penanda-prakiraan/);
  });
});
