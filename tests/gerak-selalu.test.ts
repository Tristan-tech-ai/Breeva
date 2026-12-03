import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { jawabGerak, pasangGerakSelalu } from '../src/lib/gerakSelalu';

// M-D252 (Tristan 3 Dec): animations run even when the laptop asks for reduced motion
describe('M-D252 animations always on', () => {
  it('answers reduced-motion queries as no preference and leaves other queries alone', () => {
    expect(jawabGerak('(prefers-reduced-motion: reduce)')).toBe('tidak');
    expect(jawabGerak('(prefers-reduced-motion)')).toBe('tidak'); // framer-motion asks this way
    expect(jawabGerak('(prefers-reduced-motion: no-preference)')).toBe('ya');
    expect(jawabGerak('(prefers-color-scheme: dark)')).toBeNull();
  });

  it('wraps matchMedia once: a laptop that reduces motion now reports no reduction', () => {
    // a laptop with animation effects off: every reduced-motion query matches, as the browser would answer
    const asli = (q: string) => ({ matches: q === 'all' || q.includes('reduce') || q === '(prefers-reduced-motion)', media: q }) as unknown as MediaQueryList;
    const w: { matchMedia?: (q: string) => MediaQueryList } = { matchMedia: asli };
    expect(w.matchMedia!('(prefers-reduced-motion: reduce)').matches).toBe(true);
    pasangGerakSelalu(w);
    expect(w.matchMedia!('(prefers-reduced-motion: reduce)').matches).toBe(false);
    expect(w.matchMedia!('(prefers-reduced-motion)').matches).toBe(false);
    expect(w.matchMedia!('(prefers-reduced-motion: no-preference)').matches).toBe(true);
    expect(w.matchMedia!('(min-width: 1024px)').media).toBe('(min-width: 1024px)');
    const sekali = w.matchMedia;
    pasangGerakSelalu(w);
    expect(w.matchMedia).toBe(sekali);
  });

  it('is loaded before the app, and no stylesheet switches animations off for reduced motion', () => {
    const main = readFileSync('src/main.tsx', 'utf8');
    expect(main.indexOf("import './lib/gerakSelalu'")).toBeGreaterThan(-1);
    expect(main.indexOf("import './lib/gerakSelalu'")).toBeLessThan(main.indexOf("import App from"));
    expect(readFileSync('src/index.css', 'utf8')).not.toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });
});
