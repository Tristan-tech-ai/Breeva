import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-F39 (uji cari tanpa internet, 1 Des): the offline banner, fixed at the top and two lines tall at 412 px, took the tap
// meant for Beranda's search box, so the offline place search could not be opened by a finger.
describe('offline banner lets taps through (M-F39)', () => {
  it('has no control and does not catch pointer events', () => {
    const src = readFileSync('src/components/ui/OfflineBanner.tsx', 'utf8');
    expect(src).toMatch(/className="pointer-events-none fixed top-0/);
    expect(src).not.toMatch(/<button|onClick|<a /);
  });
});
