import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sesudahGambar } from '../src/hooks/useSesudahGambar';

// M-D26: on a slow phone the first render of /home was one 410 ms task and /peta one 330 ms task; the parts not needed for
// the first picture mount one frame after the first paint, as a second task (A/B CPU 6x: /home 430 -> 331 ms, /peta
// 369 -> 260 ms; D:/breeva-ml-data/regresi_kamis/m_d26_ab_*.json).
describe('mounting after the first paint (M-D26)', () => {
  it('waits for the next frame, then one more task', () => {
    const urutan: string[] = [];
    let frame: (() => void) | null = null, task: (() => void) | null = null;
    sesudahGambar(() => urutan.push('lanjut'), (f) => { frame = f; return 1; }, (f) => { task = f; });
    expect(urutan).toEqual([]);
    frame!();
    expect(urutan).toEqual([]);
    task!();
    expect(urutan).toEqual(['lanjut']);
  });

  it('a page left before the frame never mounts the rest', () => {
    const urutan: string[] = [];
    let frame: (() => void) | null = null, task: (() => void) | null = null;
    const batal = sesudahGambar(() => urutan.push('lanjut'), (f) => { frame = f; return 1; }, (f) => { task = f; });
    batal();
    frame!(); task!();
    expect(urutan).toEqual([]);
  });

  it('/home defers the bottom sheet and closed panels, /peta everything under the map', () => {
    const home = readFileSync('src/pages/HomePage.tsx', 'utf8');
    for (const k of ['<BottomSheet>', '<PlaceDetailSheet', '<MapLayersSheet', '<Sidebar']) expect(home).toMatch(new RegExp(`lapisDua &&[^\\n]*\\n?\\s*${k}|lapisDua && ${k}`));
    const peta = readFileSync('src/pages/ExploreMapPage.tsx', 'utf8');
    expect(peta.indexOf('{lapisDua && (<>')).toBeLessThan(peta.indexOf('Udara per kota'));
    expect(peta.indexOf('{lapisDua && (<>')).toBeGreaterThan(peta.indexOf('<LeafletMap'));
  });
});
