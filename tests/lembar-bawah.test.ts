import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-F66 (uji lembar rute 360x740 dan 412x915, 1 Des): the bottom bar plus its raised Beranda button reach 88 px from the
// screen edge; the sheet's content padding was pb-20 (80 px), so the last "Mulai" button sat 8 px under the Beranda button.
describe('Beranda sheet leaves room for the bottom bar (M-F66)', () => {
  it('pads the scrolling content by at least 112 px', () => {
    const src = readFileSync('src/components/map/BottomSheet.tsx', 'utf8');
    const m = src.match(/overflow-y-auto px-4 pb-(\d+) /);
    expect(m).not.toBeNull();
    expect(Number(m![1]) * 4).toBeGreaterThanOrEqual(112);
  });
});
