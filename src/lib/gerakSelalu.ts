/**
 * M-D252 (Tristan 3 Dec: "three.js and the other animations must run even when the laptop turns them off"): a friend's
 * laptop had Windows animation effects off, which browsers report as prefers-reduced-motion: reduce, so the landing
 * page's three.js particles, the wind particles on the map (frozen streaks) and the app's transitions were all switched
 * off. For the final's demo on a committee laptop the app answers every reduced-motion question in script with "no
 * preference" (the CSS rules that killed animations were removed in index.css). Imported first in main.tsx.
 */
type Jawab = 'ya' | 'tidak' | null;

/** How a matchMedia query about reduced motion is answered: 'ya' = matches, 'tidak' = never; null = not about motion. */
export function jawabGerak(query: string): Jawab {
  const q = query.replace(/\s+/g, '').toLowerCase();
  if (!q.includes('prefers-reduced-motion')) return null;
  return q.includes('no-preference') ? 'ya' : 'tidak';
}

interface JendelaMedia { matchMedia?: (q: string) => MediaQueryList }

/** Wraps window.matchMedia once: reduced-motion queries are answered as "no preference", every other query as before. */
export function pasangGerakSelalu(w: JendelaMedia = typeof window !== 'undefined' ? window : {}): void {
  const asli = w.matchMedia?.bind(w);
  const tanda = w as JendelaMedia & { __gerakSelalu?: boolean };
  if (!asli || tanda.__gerakSelalu) return;
  tanda.__gerakSelalu = true;
  w.matchMedia = (q: string) => {
    const j = jawabGerak(q);
    return j == null ? asli(q) : asli(j === 'ya' ? 'all' : 'not all');
  };
}

pasangGerakSelalu();
