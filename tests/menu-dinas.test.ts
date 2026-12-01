import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { isiWilayah, MENU_DINAS } from '../src/lib/menuDinas';

// M-F137: the government pages are in the app menu, on the region the map last showed
describe('app menu lists the pages for local government (M-F137)', () => {
  it('priority list and sensor sites open on the current region; monitoring and validation are national', () => {
    const paths = MENU_DINAS.map((m) => isiWilayah(m.path, 'kota_bogor'));
    expect(paths).toEqual(['/prioritas?wilayah=kota_bogor', '/sensor/titik?wilayah=kota_bogor', '/pantau', '/validasi']);
    expect(isiWilayah(MENU_DINAS[0].path, 'badung_denpasar')).toBe('/prioritas?wilayah=badung_denpasar');
  });
  it('the sidebar renders the section and fills the region into each link', () => {
    const sb = readFileSync('src/components/layout/Sidebar.tsx', 'utf8');
    expect(sb).toContain("title: 'Untuk pemerintah daerah'");
    for (let k = 0; k < MENU_DINAS.length; k++) expect(sb).toContain(`...MENU_DINAS[${k}]`);
    expect(sb).toMatch(/to=\{isiWilayah\(item\.path, wilayahMenu\(\)\)\}/);
    expect(sb).toMatch(/fieldRegionOf\(useMapStore\.getState\(\)\.center\)\?\.name \?\? startRegionHere\(\)\.name/);
  });
  // M-K45: axe color-contrast flagged the grey-400 section titles (Untuk pemerintah daerah, Kontribusi) on white
  it('section titles of the menu are dark enough to read (WCAG AA)', () => {
    const sb = readFileSync('src/components/layout/Sidebar.tsx', 'utf8');
    expect(sb).toMatch(/pt-4 pb-1 text-\[10px\] font-semibold text-gray-600 dark:text-gray-300 uppercase/);
    expect(sb).not.toMatch(/pt-4 pb-1 text-\[10px\] font-semibold text-gray-400/);
    // the sign-out / leave-guest buttons: red-500 on white was 3.8:1
    expect(sb).not.toMatch(/font-medium text-red-500/);
  });
});

// M-K52: the status page (data freshness, save for offline) is reachable from the app menu
describe('app menu links the status page (M-K52)', () => {
  it('lists Status data dan tanpa internet', () => {
    const sb = readFileSync('src/components/layout/Sidebar.tsx', 'utf8');
    expect(sb).toMatch(/label: 'Status data dan tanpa internet', path: '\/status'/);
  });
});
