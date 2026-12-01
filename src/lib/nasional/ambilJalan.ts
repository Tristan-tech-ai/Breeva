/**
 * M-D19: road tiles of the national exhaust layer, fetched once for the page. Each of the two workers opened its own
 * PMTiles archive, so a first visit of Kota Bandung on /peta downloaded 22 of 50 road tile ranges twice (2,169 KB in all,
 * 1,257 KB of road tiles). The page now holds one archive and one download per tile; the workers ask it through a
 * MessagePort. At most a few requests run at once, oldest first, so the first tile's roads arrive first on a slow link.
 */

/** The national road archive the exhaust workers read. */
export function jalanNasionalUrl(base: string): string {
  return `${base}/tiles/jalan/2026-11/indonesia_jalan.pmtiles`;
}

/** Runs at most n tasks at once, in the order they were given. */
export function batasSerentak(n: number): <T>(kerja: () => Promise<T>) => Promise<T> {
  let jalan = 0;
  const antre: Array<() => void> = [];
  const lanjut = () => {
    while (jalan < n && antre.length) { jalan++; antre.shift()!(); }
  };
  return <T>(kerja: () => Promise<T>) => new Promise<T>((ok, gagal) => {
    antre.push(() => { kerja().then(ok, gagal).finally(() => { jalan--; lanjut(); }); });
    lanjut();
  });
}

export type AmbilJalan = (z: number, x: number, y: number) => Promise<ArrayBuffer | null>;

/**
 * One download per tile (the same tile asked twice shares the first request), at most `serentak` at once, the last
 * `simpan` tiles kept. A failed tile is forgotten so it can be asked again.
 */
export function buatAmbilJalan(getZxy: AmbilJalan, serentak = 6, simpan = 192): AmbilJalan {
  const batas = batasSerentak(serentak);
  const ada = new Map<string, Promise<ArrayBuffer | null>>();
  return (z, x, y) => {
    const k = `${z}/${x}/${y}`;
    let p = ada.get(k);
    if (p) return p;
    p = batas(() => getZxy(z, x, y));
    p.catch(() => ada.delete(k));
    ada.set(k, p);
    if (ada.size > simpan) ada.delete(ada.keys().next().value as string);
    return p;
  };
}

/** The 3 x 3 block of z14 tiles a computed tile reads (itself first, then its neighbours). */
export function blokSembilan(z: number, x: number, y: number): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [[z, x, y]];
  for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) out.push([z, x + dx, y + dy]);
  return out;
}
