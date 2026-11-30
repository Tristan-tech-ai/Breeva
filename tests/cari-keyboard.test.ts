import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tombolCari } from '../src/lib/cariKeyboard';

// M-F79 (uji papan ketik saja di laptop 1280, 1 Des): on Beranda and /peta a keyboard-only visitor could type "Stasiun
// Bogor" but never pick a result: Tab left the input for the clear and filter buttons and the list closed on blur.
describe('search list keys (M-F79)', () => {
  it('ArrowDown and ArrowUp move the highlight and wrap', () => {
    expect(tombolCari('ArrowDown', -1, 3)).toEqual({ jenis: 'pindah', ke: 0 });
    expect(tombolCari('ArrowDown', 2, 3)).toEqual({ jenis: 'pindah', ke: 0 });
    expect(tombolCari('ArrowUp', -1, 3)).toEqual({ jenis: 'pindah', ke: 2 });
    expect(tombolCari('ArrowUp', 1, 3)).toEqual({ jenis: 'pindah', ke: 0 });
  });

  it('Enter picks the highlighted option, or the first one', () => {
    expect(tombolCari('Enter', 1, 3)).toEqual({ jenis: 'pilih', ke: 1 });
    expect(tombolCari('Enter', -1, 3)).toEqual({ jenis: 'pilih', ke: 0 });
    expect(tombolCari('Enter', 5, 3)).toEqual({ jenis: 'pilih', ke: 0 });
  });

  it('does nothing without options, except Escape which closes', () => {
    expect(tombolCari('ArrowDown', -1, 0)).toBeNull();
    expect(tombolCari('Enter', -1, 0)).toBeNull();
    expect(tombolCari('Escape', -1, 0)).toEqual({ jenis: 'tutup' });
    expect(tombolCari('a', 0, 3)).toBeNull();
  });

  it('the search box uses it: active descendant, ids and aria-selected on the options', () => {
    const src = readFileSync('src/components/map/SearchBar.tsx', 'utf8');
    expect(src).toMatch(/onKeyDown=\{onKeyDown\}/);
    expect(src).toMatch(/aria-activedescendant=\{aktifId\}/);
    expect(src).toMatch(/id=\{`cari-hasil-\$\{i\}`\}/);
    expect(src).toMatch(/aria-selected=\{aktifId === `cari-hasil-\$\{i\}`\}/);
    expect(src).not.toMatch(/aria-selected=\{false\}/);
  });

  it('the open list passes axe: the combobox names its listbox, the distance text has 4.5:1 contrast', () => {
    const src = readFileSync('src/components/map/SearchBar.tsx', 'utf8');
    expect(src).toMatch(/role="combobox" aria-expanded=\{showDropdown\} aria-controls=\{showDropdown \? 'search-results-list' : undefined\}/);
    // primary-600 (#059669) on white is 3.76:1 at 11 px; primary-700 (#047857) is about 5.5:1
    expect(src).toMatch(/text-primary-700 dark:text-primary-400 flex-shrink-0 max-w-\[4\.75rem\] text-right leading-tight" data-jarak-hasil/);
    // the highlight is a ring, not a grey background (grey-500 text on grey-100 was 4.39:1), and no grey-400 text on white (2.6:1)
    expect(src).toMatch(/ring-2 ring-inset ring-primary-600/);
    expect(src).not.toMatch(/'bg-gray-100 dark:bg-gray-800' : ''/);
    expect(src).not.toMatch(/text-gray-400 dark:text-gray-500/);
  });
});
