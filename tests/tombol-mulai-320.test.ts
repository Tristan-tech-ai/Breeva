import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-F75 (uji layar 320x568, 1 Des): the "Mulai: <rute>" buttons under the route cards on Beranda ran to x = 351 on a 320 px
// screen ("+36 po" cut off). Their grid had an implicit auto column, sized by the button's unshrunk text. One minmax(0, 1fr)
// column and min-w-0 on the button let the label truncate instead.
describe('Beranda start buttons fit a 320 px screen (M-F75)', () => {
  const src = readFileSync('src/pages/HomePage.tsx', 'utf8');
  const i = src.indexOf('startDeviceWalk(k)');
  const blok = src.slice(src.lastIndexOf('<div className="grid', i), i + 600);

  it('the grid has one shrinkable column', () => {
    expect(blok).toMatch(/<div className="grid grid-cols-1 gap-2">/);
  });

  it('the button may shrink below its text and the label truncates', () => {
    expect(blok).toMatch(/className="w-full min-w-0 flex items-center/);
    expect(blok).toMatch(/<span className="truncate">Mulai: \{c\.label\}<\/span>/);
  });
});
