import { useEffect, useState } from 'react';

/**
 * M-D26: true from the frame after the first paint. On a slow phone the first render of the app map was one 410 ms task
 * (React 244 ms, framer-motion measuring the bottom sheet, 134 ms of forced layout). Parts that are not needed for the
 * first picture (the bottom sheet's cards, closed panels) mount one frame later, as a second, shorter task.
 */
export function sesudahGambar(lanjut: () => void, raf: (f: () => void) => number = requestAnimationFrame, timer: (f: () => void) => unknown = (f) => setTimeout(f, 0)): () => void {
  let batal = false;
  raf(() => { timer(() => { if (!batal) lanjut(); }); });
  return () => { batal = true; };
}

export function useSesudahGambar(): boolean {
  const [siap, setSiap] = useState(false);
  useEffect(() => sesudahGambar(() => setSiap(true)), []);
  return siap;
}
