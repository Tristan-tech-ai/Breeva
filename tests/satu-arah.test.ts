import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bacaSatuArah, tulisSatuArah, urlSatuArah, SATU_ARAH_VERSI } from '../src/lib/route/satuArah';

describe('jalan satu arah untuk motor (M-F120)', () => {
  it('berkas BSA1 ditulis lalu dibaca kembali sebagai masker ruas', () => {
    const b = tulisSatuArah(10, [2, 7]);
    const m = bacaSatuArah(b, 10)!;
    expect([...m]).toEqual([0, 0, 1, 0, 0, 0, 0, 1, 0, 0]);
  });
  it('berkas untuk graf lain, rusak, atau bukan BSA1 ditolak (tanpa masker, rute seperti dulu)', () => {
    expect(bacaSatuArah(tulisSatuArah(10, [2]), 11)).toBeNull();
    expect(bacaSatuArah(new Uint8Array([1, 2, 3]), 10)).toBeNull();
    const pendek = tulisSatuArah(10, [2, 3]).subarray(0, 14);
    expect(bacaSatuArah(pendek, 10)).toBeNull();
  });
  it('ruas tertutup tidak boleh dilewati motor; jalan kaki tidak memakai masker', () => {
    const cost = readFileSync('src/lib/route/cost.ts', 'utf8');
    expect(cost).toMatch(/\(!satu \|\| !!denda \|\| satu\[e\] !== 1\)/);
    expect(cost).toMatch(/if \(mode === 'walk'\) return \{ speed: 1\.3, exposureOf \};/);
  });
  it('mesin rute HP memuat masker wilayah dan Simpan wilayah ikut menyimpannya', () => {
    expect(readFileSync('src/workers/route.worker.ts', 'utf8')).toMatch(/urlSatuArah\(files\.shapesUrl\)/);
    expect(readFileSync('src/workers/route.worker.ts', 'utf8')).toMatch(/harga: hArr \?\? undefined, satuArah \}/);
    expect(readFileSync('src/lib/pwa/offlineRegion.ts', 'utf8')).toMatch(/urlSatuArah\(/);
  });
});

describe('rute motor dan masker satu arah (M-F120)', async () => {
  const { WalkGraph } = await import('../src/lib/route/walkGraph');
  const { route } = await import('../src/lib/route/router');
  const { motorAllowedClass, motorNode, motorRoute } = await import('../src/lib/route/cost');
  const { satuArahText } = await import('../src/lib/route/summary');
  const g = new WalkGraph(new Uint8Array(readFileSync('tests/fixtures/graph_small.bin')));
  const no2 = Float64Array.from({ length: g.m }, (_, e) => 10 + (e % 5));
  const pasangan: Array<[number, number]> = [];
  for (let s = 0; s < g.n; s++) for (let t = 0; t < g.n; t++) {
    if (s !== t && motorNode(g, s) && motorNode(g, t) && motorRoute(route, g, 'motor', s, t, { no2 })) pasangan.push([s, t]);
  }

  it('tanpa masker: rute sama seperti dulu dan tidak ada meter melawan arah', () => {
    expect(pasangan.length).toBeGreaterThan(0);
    for (const [s, t] of pasangan) expect(motorRoute(route, g, 'motor', s, t, { no2 })!.melawanArahM).toBe(0);
  });
  // M-F139: a shown route never rides against a one-way; the fallback only measures it for the card's reason
  it('ruas yang ditutup tidak pernah dilewati: ada jalan lain = rute taat, tidak ada = tanpa rute (cadangan hanya untuk diagnosis)', () => {
    let tanpa = 0;
    for (const [s, t] of pasangan) {
      const r0 = motorRoute(route, g, 'motor', s, t, { no2 })!;
      const mask = new Uint8Array(g.m);
      for (const e of r0.route.edges) mask[e] = 1;
      const r = motorRoute(route, g, 'motor', s, t, { no2, satuArah: mask });
      if (r) {
        expect(r.melawanArahM).toBe(0);
        expect(r.route.edges.some((e) => mask[e] === 1)).toBe(false);
      } else {
        tanpa++;
        const d = motorRoute(route, g, 'motor', s, t, { no2, satuArah: mask }, false, true);
        expect(d).not.toBeNull();
        const dipakai = d!.route.edges.filter((e) => mask[e] === 1).reduce((a, e) => a + g.lenDm[e] / 10, 0);
        expect(d!.melawanArahM).toBe(Math.round(dipakai));
      }
    }
    expect(tanpa).toBeGreaterThan(0); // the fixture has trips whose only way is the closed one
  });
  it('semua jalan keluar dari titik berangkat ditutup: tanpa rute; diagnosis menyebut meternya', () => {
    const [s, t] = pasangan[0];
    const mask = new Uint8Array(g.m);
    for (let e = g.off[s]; e < g.off[s + 1]; e++) if (motorAllowedClass(g, e)) mask[e] = 1;
    expect(motorRoute(route, g, 'motor', s, t, { no2, satuArah: mask })).toBeNull();
    const d = motorRoute(route, g, 'motor', s, t, { no2, satuArah: mask }, false, true)!;
    expect(d.melawanArahM).toBeGreaterThan(0);
  });
  it('pesan tanpa rute taat menyebut meternya dan tidak menyarankan melawan arah', async () => {
    const { tanpaRuteTaatText } = await import('../src/lib/route/summary');
    expect(tanpaRuteTaatText(96)).toMatch(/^Tidak ada rute motor yang taat aturan jalan .*satu arah atau lewat jalan yang ditutup untuk motor sekitar 100 m.*tidak kami tampilkan/);
    expect(tanpaRuteTaatText(4)).toMatch(/sekitar 10 m/);
    const w = readFileSync('src/workers/route.worker.ts', 'utf8');
    expect(w).toMatch(/motorRoute\(route, g, 'motor', s, t, inp, true, true\)/);
  });
  it('kalimat kartu: kosong untuk 0, dibulatkan ke puluhan meter', () => {
    expect(satuArahText(0)).toBeNull();
    expect(satuArahText(undefined)).toBeNull();
    expect(satuArahText(4)).toMatch(/^Sekitar 10 m rute ini melawan arah jalan satu arah/);
    expect(satuArahText(1234)).toMatch(/^Sekitar 1\.230 m /);
  });
});

describe('denda satu arah di mesin rute (M-F120)', async () => {
  const { WalkGraph } = await import('../src/lib/route/walkGraph');
  const { route } = await import('../src/lib/route/router');
  const g = new WalkGraph(new Uint8Array(readFileSync('tests/fixtures/graph_small.bin')));
  it('penaltyOf menambah biaya tetapi waktu dan panjang rute tetap dari ruasnya', () => {
    const r0 = route(g, 0, 8, 0, { speed: 1.3 })!;
    const r1 = route(g, 0, 8, 0, { speed: 1.3, penaltyOf: () => 0 })!;
    expect(r1.edges).toEqual(r0.edges);
    expect(r1.timeS).toBeCloseTo(r0.timeS, 6);
    // a huge penalty on the first route's first edge moves the route off it when another way exists
    const e0 = r0.edges[0];
    const r2 = route(g, 0, 8, 0, { speed: 1.3, penaltyOf: (e) => (e === e0 ? 1e6 : 0) })!;
    expect(r2).not.toBeNull();
    if (r2.edges[0] !== e0) expect(r2.edges.includes(e0)).toBe(false);
  });
});

describe('versi masker (cache-first di HP)', () => {
  it('berkas masker diturunkan dari berkas bentuk dan memuat versinya', () => {
    expect(SATU_ARAH_VERSI).toBe(3); // M-F143: v3 adds roads closed to motorcycles
    expect(urlSatuArah('https://cdn/graphs/2026-11/kota_bogor_bentuk2.bin')).toBe('https://cdn/graphs/2026-11/kota_bogor_satu_arah_v3.bin?v=3');
  });
});
