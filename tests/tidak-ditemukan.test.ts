import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-F41 (uji akun di Chrome, 1 Des): /history and every other unknown address rendered a white page with no way back.
describe('unknown addresses (M-F41)', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  it('has one catch-all route, last, and sends the old /history to the walk history', () => {
    expect(app).toMatch(/<Route path="\/history" element=\{<Navigate to="\/profile\/history" replace \/>\} \/>/);
    expect(app.match(/path="\*"/g)?.length).toBe(1);
    const star = app.indexOf('path="*"');
    expect(app.indexOf('<Route path=', star + 1)).toBe(-1); // nothing after it
  });
  it('the page says what happened in Indonesian, links back, and is not indexed', () => {
    const page = readFileSync('src/pages/TidakDitemukanPage.tsx', 'utf8');
    expect(page).toMatch(/Halaman tidak ditemukan/);
    expect(page).toMatch(/to="\/home"/);
    expect(page).toMatch(/to="\/peta"/);
    expect(page).toMatch(/<NoIndex \/>/);
  });
  it('M-D52: old account addresses lead to the real pages, each target is a real route', () => {
    const pasangan: [string, string][] = [['/achievements', '/profile/achievements'], ['/transactions', '/profile/transactions'],
      ['/settings', '/profile/settings'], ['/contributions', '/contribute'], ['/exposure', '/paparan'], ['/tentang', '/about']];
    for (const [lama, baru] of pasangan) {
      expect(app).toContain(`<Route path="${lama}" element={<Navigate to="${baru}" replace />} />`);
      expect(app).toContain(`path="${baru}" element={`.replace('element={', '')); // the target exists as its own route
    }
  });
});
