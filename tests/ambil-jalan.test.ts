import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { batasSerentak, blokSembilan, buatAmbilJalan, jalanNasionalUrl } from '../src/lib/nasional/ambilJalan';
import { earlyFieldScript, parseRegions } from '../early-field.mjs';

// M-D19: a first visit of /peta in Kota Bandung downloaded 2,169 KB; the two exhaust workers each opened the national road
// archive, so 22 of 50 road tile ranges came twice, and each worker waited for one tile's roads before asking for the next.
describe('one download per road tile for both exhaust workers (M-D19)', () => {
  it('shares the request when two workers ask for the same tile, and asks again after a failure', async () => {
    const diminta: string[] = [];
    let gagalSekali = true;
    const ambil = buatAmbilJalan(async (z, x, y) => {
      diminta.push(`${z}/${x}/${y}`);
      if (`${z}/${x}/${y}` === '14/9/9' && gagalSekali) { gagalSekali = false; throw new Error('putus'); }
      return new ArrayBuffer(8);
    });
    const [a, b] = await Promise.all([ambil(14, 1, 2), ambil(14, 1, 2)]);
    expect(a).toBe(b);
    expect(diminta).toEqual(['14/1/2']);
    await expect(ambil(14, 9, 9)).rejects.toThrow('putus');
    expect(await ambil(14, 9, 9)).toBeInstanceOf(ArrayBuffer);
    expect(diminta.filter((k) => k === '14/9/9')).toHaveLength(2);
  });

  it('runs at most n downloads at once, oldest first', async () => {
    const batas = batasSerentak(2);
    let jalan = 0, puncak = 0;
    const urutan: number[] = [];
    const kerja = (i: number) => batas(async () => {
      jalan++; puncak = Math.max(puncak, jalan); urutan.push(i);
      await new Promise((r) => setTimeout(r, 5));
      jalan--;
      return i;
    });
    const hasil = await Promise.all([0, 1, 2, 3, 4].map(kerja));
    expect(hasil).toEqual([0, 1, 2, 3, 4]);
    expect(puncak).toBe(2);
    expect(urutan).toEqual([0, 1, 2, 3, 4]);
  });

  it('a computed tile reads itself first, then its 8 neighbours; the archive is the national road file', () => {
    const b = blokSembilan(14, 10, 20);
    expect(b[0]).toEqual([14, 10, 20]);
    expect(b).toHaveLength(9);
    expect(new Set(b.map((t) => t.join('/'))).size).toBe(9);
    expect(jalanNasionalUrl('https://cdn.test')).toBe('https://cdn.test/tiles/jalan/2026-11/indonesia_jalan.pmtiles');
  });

  it('the worker asks the page through its port and fetches a whole batch at once', () => {
    const w = readFileSync('src/workers/asapNasional.worker.ts', 'utf8');
    expect(w).toMatch(/type === 'jalan'\) \{ pakaiPort/);
    expect(w).toMatch(/for \(const \[z, x, y\] of \(ev\.data as AsapReq\)\.tiles\) for \(const \[zz, xx, yy\] of blokSembilan\(z, x, y\)\) void tile\(zz, xx, yy\)/);
    const l = readFileSync('src/components/map/NationalExhaustLayer.ts', 'utf8');
    expect(l).toMatch(/w\.postMessage\(\{ type: 'jalan', port: ch\.port2 \}, \[ch\.port2\]\)/);
    expect(l).toMatch(/markFieldDrawn\(window\)/);
  });
});

describe('the inline script asks for no region file when the map opens outside the regions (M-D19)', () => {
  const regions = parseRegions(readFileSync('src/lib/field/source.ts', 'utf8'));
  const run = (search: string) => {
    const calls: string[] = [];
    const fetch = (url: string) => { calls.push(url); return Promise.resolve({ ok: true, status: 206, json: () => Promise.resolve({}), arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)), headers: { get: () => null } }); };
    const code = (earlyFieldScript('https://cdn.test', regions, 'peta') as string).replace(/^<script>|<\/script>$/g, '');
    const Intl = { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: 'Asia/Jakarta' }) }) };
    runInNewContext(code, { URLSearchParams, location: { search, pathname: '/peta' }, fetch, window: {}, Error, localStorage: { getItem: () => null }, Intl });
    return calls;
  };
  it('Kota Bandung: nothing; Kota Bogor and no ?pusat: the region as before', () => {
    expect(run('?pusat=-6.9147,107.6098,14')).toEqual([]);
    expect(run('?pusat=-6.5987,106.8096,15')).toEqual(['https://cdn.test/v/kota_bogor/manifest.json', 'https://cdn.test/tiles/2026-11/kota_bogor.pmtiles']);
    expect(run('')).toHaveLength(2);
    expect(run('?pusat=abc')).toHaveLength(2);
  });
});
