import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// M-D139 (M-D122, 2 Dec): on a first visit the one-time "Siap dibuka tanpa internet" card covered the route's Mulai
// buttons for 3.2 s and took the taps. The card now lets taps through; only its own buttons take them.
describe('PWA status card lets taps through (M-D139)', () => {
  const src = readFileSync('src/components/ui/PWAStatusToast.tsx', 'utf8');

  it('the card container ignores pointer events', () => {
    expect(src).toMatch(/className="fixed left-4 right-4 bottom-36 z-\[120\] mx-auto max-w-md pointer-events-none"/);
    expect(src).toContain('data-pwa-toast');
  });

  it('its Tutup button and its action button still take taps', () => {
    const tombol = src.match(/<button[\s\S]*?className="([^"]*)"/g) || [];
    expect(tombol.length).toBe(2);
    for (const b of tombol) expect(b).toContain('pointer-events-auto');
  });
});
