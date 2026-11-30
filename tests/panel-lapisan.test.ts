import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-F38 (lapisan Beranda di Kota Bogor, 1 Des): in 'Asap kendaraan' mode the panel also showed "AQI (US EPA) VAYU Engine",
// a status line "0.0 m/s ... 0 ruas" from the old pipeline, and the forecast readout "+5h — 07.58" for the 07.00 choice.
describe('layers panel of the home map (M-F38)', () => {
  const s = readFileSync('src/components/map/MapLayersSheet.tsx', 'utf8');
  it('the index header, its colour bar and the tip belong to the total mode only', () => {
    expect(s).toMatch(/\{roadDisplayMode === 'total' && \(<>\s*<div className="flex items-center justify-between mb-3">/);
    expect(s).toMatch(/\{roadDisplayMode === 'total' && <div className="mt-3 flex items-start gap-2/);
    expect(s).not.toMatch(/VAYU Engine/);
  });
  it('hides the empty status line and writes decimals the Indonesian way', () => {
    expect(s).toMatch(/roadLayerMeta && roadLayerMeta\.count > 0 && \(<>/);
    expect(s).not.toMatch(/wind_speed \?\? 0\)\.toFixed\(1\)/);
  });
  it('names the chosen forecast hour by its own label', () => {
    expect(s).toMatch(/forecastOptions\?\.find\(\(o\) => o\.ahead === forecastHour\)\?\.label/);
    expect(s).not.toMatch(/`\+\$\{forecastHour\}h — /);
  });
});
