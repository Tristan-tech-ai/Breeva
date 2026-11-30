import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { perluGulirAtas } from '../src/lib/gulir';

// M-F31 (alur juri Dinas, 1 Des): "Rute ke sini" from a scrolled /prioritas list opened /peta at 1.177 px, map off screen.
describe('a new page opens at its top (M-F31)', () => {
  it('scrolls up on a link to another path, not on Back, not on the first load, not on a query change', () => {
    expect(perluGulirAtas('/prioritas', '/peta', 'PUSH')).toBe(true);
    expect(perluGulirAtas('/pantau/kota-bogor', '/prioritas', 'REPLACE')).toBe(true);
    expect(perluGulirAtas('/peta', '/prioritas', 'POP')).toBe(false); // Back keeps the browser's position
    expect(perluGulirAtas(null, '/peta', 'PUSH')).toBe(false); // first render
    expect(perluGulirAtas('/peta', '/peta', 'PUSH')).toBe(false); // ?rute= or #anchor on the same page
  });

  it('is mounted once inside the router', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toMatch(/<BrowserRouter>\s*<GulirKeAtas \/>/);
    expect(app.match(/<GulirKeAtas \/>/g)?.length).toBe(1);
  });
});
