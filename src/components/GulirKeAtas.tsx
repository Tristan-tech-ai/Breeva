import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { perluGulirAtas } from '../lib/gulir';

/** Scrolls to the top when a link opens another page (rule and reason in lib/gulir.ts, M-F31). */
export default function GulirKeAtas() {
  const { pathname } = useLocation();
  const jenis = useNavigationType();
  const lalu = useRef<string | null>(null);
  useEffect(() => {
    if (perluGulirAtas(lalu.current, pathname, String(jenis))) window.scrollTo(0, 0);
    lalu.current = pathname;
  }, [pathname, jenis]);
  return null;
}
