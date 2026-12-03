import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// T12-107 (Tristan 3 Dec 19.18, rehearsal on a laptop): typing "Stasiun Bogor" and clicking the result did nothing. The input
// closed its list 200 ms after blur, so a press longer than that (a laptop touchpad press) lost the click. Checked in
// Chromium: a 400 ms press opened no route card before the fix.
describe('a slow press on a search result still picks it (T12-107)', () => {
  const src = readFileSync('src/components/map/SearchBar.tsx', 'utf8');
  const list = src.slice(src.indexOf('id="search-results-list"'), src.indexOf('id="search-results-list"') + 900);

  it('pressing inside the result list keeps the focus in the input', () => {
    expect(list).toMatch(/onMouseDown=\{\(e\) => \{ if \(e\.target !== e\.currentTarget\) e\.preventDefault\(\); \}\}/);
  });

  it('the input still closes the list on a real blur (a press outside the list)', () => {
    expect(src).toMatch(/onBlur=\{\(\) => setTimeout\(\(\) => setIsFocused\(false\), 200\)\}/);
  });

  it('results and recent searches still pick on click', () => {
    expect(src.match(/onClick=\{\(\) => handleSelect\(result\)\}/g)?.length).toBe(2);
  });
});
