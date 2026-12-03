import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-D230: one citizen sensor in Bogor Selatan sent data through OpenAQ until March 2026, so the status page says no
// ACTIVE citizen sensor, as the talk and the judges' answers do (M-D168)
describe('status page: Kota Bogor sensor sentence', () => {
  const src = readFileSync(new URL('../src/pages/StatusPage.tsx', import.meta.url), 'utf8');
  it('says no active citizen sensor in Kota Bogor', () => {
    expect(src).toContain('Kota Bogor belum punya sensor warga yang aktif; nilainya indikatif.');
  });
  it('no longer says Kota Bogor has no citizen sensor at all', () => {
    expect(src).not.toContain('Kota Bogor belum punya sensor warga;');
  });
});
