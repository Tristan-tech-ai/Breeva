import { describe, expect, it } from 'vitest';
import { buatTungguDiam } from '../src/lib/map/tungguDiam';

/** A hand-run timer: `jalan()` fires what is due. */
function jam() {
  let n = 0;
  const t = new Map<number, () => void>();
  return {
    atur: (f: () => void) => { t.set(++n, f); return n; },
    batal: (k: unknown) => { t.delete(k as number); },
    jalan: () => { const a = [...t.values()]; t.clear(); a.forEach((f) => f()); },
    ada: () => t.size,
  };
}
const selesaiKah = async (p: Promise<void>) => { let ok = false; void p.then(() => { ok = true; }); await Promise.resolve(); await Promise.resolve(); return ok; };

describe('M-D231 work that waits until the map is still', () => {
  it('runs at once on a still map, waits during a gesture and the pause after it, and is released when still', async () => {
    const j = jam();
    const d = buatTungguDiam(400, j.atur, j.batal);
    expect(await selesaiKah(d.diam())).toBe(true);
    d.mulai();
    const tunggu = d.diam();
    expect(await selesaiKah(tunggu)).toBe(false);
    d.selesai();
    // the pause after the gesture: still waiting until the timer fires
    expect(await selesaiKah(d.diam())).toBe(false);
    expect(j.ada()).toBe(1);
    // a new gesture inside the pause cancels it; nothing is released
    d.mulai();
    expect(j.ada()).toBe(0);
    d.selesai();
    j.jalan();
    expect(await selesaiKah(tunggu)).toBe(true);
    expect(await selesaiKah(d.diam())).toBe(true);
  });

  it('releases waiting work when the layer is removed, so no tile hangs', async () => {
    const j = jam();
    const d = buatTungguDiam(400, j.atur, j.batal);
    d.mulai();
    const tunggu = d.diam();
    d.hapus();
    expect(await selesaiKah(tunggu)).toBe(true);
    expect(j.ada()).toBe(0);
  });
});
