import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-F65 (1 Des): App wraps every route in <main id="main-content"> (the skip link's target), and nine public pages opened
// a second <main> inside it, so a screen reader announced two main landmarks. Pages wrap their content in a <div>.
describe('one main landmark per page (M-F65)', () => {
  it('App owns the only <main>', () => {
    expect(readFileSync('src/App.tsx', 'utf8')).toMatch(/<main id="main-content">/);
  });

  it('no page opens its own <main>', () => {
    const pages = readdirSync('src/pages').filter((f) => f.endsWith('.tsx'));
    const withMain = pages.filter((f) => /<main[\s>]/.test(readFileSync(`src/pages/${f}`, 'utf8')));
    expect(withMain).toEqual([]);
  });
});
