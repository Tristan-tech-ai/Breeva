import { describe, expect, it } from 'vitest';
import { bangunGraf, simpulTerdekat, type UbinRuas } from '../src/lib/nasional/grafNasional';
import { ruteMotorNasional } from '../src/lib/nasional/cariNasional';
import { sumberNasional } from '../src/lib/nasional/asapRuas';

// M-D20: motor routes outside the pilot regions keep to OSM one-way roads (the road tiles carry o: 1 along the line,
// -1 against it, 0 both ways; .claude/loop/nasional/ekstrak_jalan.py); walking may go both ways.
function ubin(...ruas: Array<[number, number, number, ...Array<[number, number]>]>): UbinRuas {
  const coords: number[] = [], offs: number[] = [0], nox: number[] = [], k: number[] = [], o: number[] = [];
  for (const [kelas, arah, x, ...pts] of ruas) { for (const [lo, la] of pts) coords.push(lo, la); offs.push(coords.length / 2); nox.push(x); k.push(kelas); o.push(arah); }
  return { coords: Float32Array.from(coords), offs: Uint32Array.from(offs), nox: Float32Array.from(nox), k: Uint8Array.from(k), o: Int8Array.from(o) };
}
const L0 = 107.6, B0 = -6.9, D = 0.001; // about 110 m

describe('one-way roads in the national motor graph (M-D20)', () => {
  // a short one-way street eastwards (o = 1) and a long two-way detour round it
  const g = bangunGraf([ubin(
    [5, 1, 1, [L0, B0], [L0 + D, B0], [L0 + 2 * D, B0]],
    [5, 0, 1, [L0, B0], [L0, B0 + 2 * D], [L0 + 2 * D, B0 + 2 * D], [L0 + 2 * D, B0]],
  )]);
  const w = simpulTerdekat(g, B0, L0), e = simpulTerdekat(g, B0, L0 + 2 * D);

  it('marks each directed edge: along a one-way road yes, against it no, a two-way road both', () => {
    const along: number[] = [], against: number[] = [];
    for (let u = 0; u < g.n; u++) for (let k = g.off[u]; k < g.off[u + 1]; k++) {
      if (Math.abs(g.lat[u] - B0) < 1e-6 && Math.abs(g.lat[g.target[k]] - B0) < 1e-6) (g.lon[g.target[k]] > g.lon[u] ? along : against).push(g.searah[k]);
    }
    expect(along.length).toBeGreaterThan(0);
    expect(along.every((x) => x === 1)).toBe(true);
    expect(against.every((x) => x === 0)).toBe(true);
  });

  it('a motor route takes the one-way street with it and the detour against it', () => {
    const timur = ruteMotorNasional(g, w, e).routes[0];
    expect(timur.lengthM).toBeLessThan(250); // 220 m along the one-way street
    const barat = ruteMotorNasional(g, e, w).routes[0];
    expect(barat.lengthM).toBeGreaterThan(600); // 660 m round the detour
  });

  it('o = -1 is one-way against the drawn direction, and tiles without o stay two-way', () => {
    const r = bangunGraf([ubin([5, -1, 1, [L0, B0], [L0 + 2 * D, B0]], [5, 0, 1, [L0, B0], [L0, B0 + 2 * D], [L0 + 2 * D, B0 + 2 * D], [L0 + 2 * D, B0]])]);
    const a = simpulTerdekat(r, B0, L0), b = simpulTerdekat(r, B0, L0 + 2 * D);
    expect(ruteMotorNasional(r, b, a).routes[0].lengthM).toBeLessThan(250);
    expect(ruteMotorNasional(r, a, b).routes[0].lengthM).toBeGreaterThan(600);
    const lama = ubin([5, 1, 1, [L0, B0], [L0 + 2 * D, B0]]);
    delete (lama as { o?: unknown }).o;
    const t = bangunGraf([lama]);
    expect(Array.from(t.searah).every((x) => x === 1)).toBe(true);
  });

  it('the exhaust tile keeps the flag of each road line', () => {
    const s = sumberNasional([{ props: { k: 5, o: 1 }, lines: [[[L0, B0], [L0 + D, B0]]] }, { props: { k: 7, o: -1 }, lines: [[[L0, B0], [L0, B0 + D]]] }, { props: { k: 7 }, lines: [[[L0, B0], [L0 - D, B0]]] }], 8);
    expect(s.arah).toEqual([1, -1, 0]);
  });
});

describe('street names in the national graph (M-D35)', async () => {
  const { ruasSepanjang } = await import('../src/lib/route/namaJalan');
  it('the exhaust tile keeps each line\'s OSM name, the graph each edge\'s, and a route its stretches', () => {
    const s = sumberNasional([{ props: { k: 5, n: 'Jalan Pajajaran' }, lines: [[[L0, B0], [L0 + D, B0]]] }, { props: { k: 7 }, lines: [[[L0, B0], [L0, B0 + D]]] }], 8);
    expect(s.nama).toEqual(['Jalan Pajajaran', '']);
    const t = ubin([5, 0, 1, [L0, B0], [L0 + D, B0], [L0 + 2 * D, B0]], [7, 0, 1, [L0 + 2 * D, B0], [L0 + 2 * D, B0 + D]]);
    const g = bangunGraf([{ ...t, n: ['Jalan Pajajaran', 'Gang Mawar'] }]);
    const a = simpulTerdekat(g, B0, L0), b = simpulTerdekat(g, B0 + D, L0 + 2 * D);
    const r = ruteMotorNasional(g, a, b).routes[0];
    const jalan = ruasSepanjang(r.edges, r.nodes, { off: g.off, target: g.target, titik: () => 2 }, g.namaE, g.nama, null);
    expect(jalan.map(([, n]) => n)).toEqual(['Jalan Pajajaran', 'Gang Mawar']);
    // tiles kept before M-D35 have no names: every edge is nameless, nothing breaks
    expect(Array.from(bangunGraf([t]).namaE).every((x) => x === 0)).toBe(true);
  });
});
