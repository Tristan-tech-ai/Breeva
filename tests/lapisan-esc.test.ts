import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('panel Lapisan menutup dengan Esc (M-F116)', () => {
  it('MapLayersSheet mendengarkan Escape selama terbuka dan memanggil onClose', () => {
    const src = readFileSync('src/components/map/MapLayersSheet.tsx', 'utf8');
    expect(src).toMatch(/e\.key === 'Escape'\) onClose\(\)/);
    expect(src).toMatch(/if \(!isOpen\) return;/);
  });
});
