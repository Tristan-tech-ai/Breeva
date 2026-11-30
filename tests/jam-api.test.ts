import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { jamApiSetempat } from '../src/lib/nasional/jamApi';

// M-F80 (uji /pantau/kota-bogor sebagai juri, 1 Des): the fire cards wrote "Titik api 2026-11-30 18:23 UTC".
// By UTC offset, not zone name: Windows with a non-Indonesian region names UTC+7 Asia/Bangkok.
describe('fire times in the viewer clock (M-F80)', () => {
  it('converts to WIB, WITA and WIT, crossing midnight', () => {
    expect(jamApiSetempat('2026-11-30T18:23Z', 7)).toBe('1 Des 01.23 WIB');
    expect(jamApiSetempat('2026-11-30T18:23Z', 8)).toBe('1 Des 02.23 WITA');
    expect(jamApiSetempat('2026-11-30T03:57Z', 9)).toBe('30 Nov 12.57 WIT');
    expect(jamApiSetempat('2026-12-31T20:05Z', 7)).toBe('1 Jan 03.05 WIB');
  });

  it('keeps UTC, labelled, at offsets outside Indonesia or unknown; leaves odd input alone', () => {
    expect(jamApiSetempat('2026-11-30T18:23Z', 1)).toBe('30 Nov 18.23 UTC');
    expect(jamApiSetempat('2026-11-30T18:23Z', null)).toBe('30 Nov 18.23 UTC');
    expect(jamApiSetempat('kemarin', 7)).toBe('kemarin');
  });

  it('no fire card writes the raw UTC string any more', () => {
    for (const f of ['src/lib/nasional/petaPantau.ts', 'src/pages/PantauPage.tsx', 'src/components/pantau/KabKotaView.tsx']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/replace\('Z', ' UTC'\)/);
      expect(src, f).toMatch(/jamApiSetempat\(/);
    }
  });
});
