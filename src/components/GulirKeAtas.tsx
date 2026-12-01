import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { bisaPulih, kunciGulir, perluGulirAtas } from '../lib/gulir';

/**
 * Scrolls to the top when a link opens another page (rule and reason in lib/gulir.ts, M-F31); on Back (POP) puts the page
 * where it was, also when its list is drawn only after loading (M-F114).
 */
export default function GulirKeAtas() {
  const { pathname, key } = useLocation();
  const jenis = useNavigationType();
  const lalu = useRef<string | null>(null);
  // the entry on screen now (set while rendering): a scroll event that arrives after the next page was drawn (the browser
  // clamping the old position to the shorter new page: 2.400 -> 994 px) must not overwrite the old entry's position
  const kunciAktif = useRef(key);
  kunciAktif.current = key;
  useEffect(() => {
    if (perluGulirAtas(lalu.current, pathname, String(jenis))) window.scrollTo(0, 0);
    lalu.current = pathname;
  }, [pathname, jenis]);

  // keep this entry's position while the user scrolls (one write per frame at most)
  useEffect(() => {
    let tunda = 0;
    const simpan = () => {
      if (tunda) return;
      tunda = requestAnimationFrame(() => {
        tunda = 0;
        if (kunciAktif.current !== key) return;
        try { sessionStorage.setItem(kunciGulir(key), String(Math.round(window.scrollY))); } catch { /* private mode */ }
      });
    };
    window.addEventListener('scroll', simpan, { passive: true });
    return () => { window.removeEventListener('scroll', simpan); if (tunda) cancelAnimationFrame(tunda); };
  }, [key]);

  // Back: put the page where it was once it is tall enough, trying for up to 3 s
  useEffect(() => {
    if (String(jenis) !== 'POP') return;
    let y = 0;
    try { y = Number(sessionStorage.getItem(kunciGulir(key))) || 0; } catch { y = 0; }
    if (y <= 0) return;
    let n = 0, t = 0;
    const coba = () => {
      const tinggi = document.documentElement.scrollHeight;
      if (bisaPulih(y, tinggi, window.innerHeight) || n >= 30) { window.scrollTo(0, y); return; }
      n++;
      t = window.setTimeout(coba, 100);
    };
    coba();
    return () => window.clearTimeout(t);
  }, [key, jenis]);
  return null;
}
