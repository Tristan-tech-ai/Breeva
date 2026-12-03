import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { PMTiles } from 'pmtiles';
import { FIELD_DRAWN_EVENT, fieldBase } from '../../lib/field/source';
import { markFieldDrawn } from '../../lib/field/firstDraw';
import { buatAmbilJalan, jalanNasionalUrl } from '../../lib/nasional/ambilJalan';
import { opacityFor, weightFor } from '../../lib/roadColors';
import { warnaNasional } from '../../lib/nasional/warnaNasional';
import { kabKotaDiTitik, latarSini, muatIndeksKabKota, type KabKota } from '../../lib/nasional/kabkota';
import { no2Sini, type LatarFile, type LatarNo2File } from '../../lib/nasional/latar';
import type { PollutantType, RoadDisplayMode } from '../../types';
import { inPilot, jumlahWorkerAsap, KODE_KELAS, LABEL_ASAP_NASIONAL, NATIONAL_MIN_ZOOM } from '../../lib/nasional/ubinView';
import { gambarAsap, kotakMerc, pusatUbin, UBIN_ASAP_Z, ubinDalamKotak, ubinInduk, type UbinSiap } from '../../lib/nasional/gambarAsap';
import { FIELD_REGIONS } from '../../lib/field/source';
import { UBIN_HEMAT } from '../../lib/mapPerf';
import { catatanSekali } from '../../lib/map/catatanSekali';
import { buatTungguDiam } from '../../lib/map/tungguDiam';
import type { AsapPeta, AsapReq } from '../../workers/asapNasional.worker';

/** Computed tiles kept in memory for the hour (a screen needs about a dozen; panning back must not recompute). */
const SIMPAN = 96;

/** M-D231: the pilot boxes; tiles wholly inside them are left to the cloud field, and the workers drop the roads inside them. */
const PILOT = FIELD_REGIONS.map((r) => kotakMerc(r.bounds));

/** The grid layer: one canvas per map tile, drawn from the computed z14 tiles it needs (gambarAsap.ts). */
function lapisanAsap(minta: (x: number, y: number) => Promise<UbinSiap>, gaya: Parameters<typeof gambarAsap>[5], hidup: () => boolean,
  diam: () => Promise<void>): L.GridLayer {
  const Lapisan = L.GridLayer.extend({
    createTile(this: L.GridLayer, coords: L.Coords, done: L.DoneCallback) {
      const size = this.getTileSize();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const c = L.DomUtil.create('canvas') as HTMLCanvasElement;
      c.width = size.x * dpr; c.height = size.y * dpr;
      c.style.width = `${size.x}px`; c.style.height = `${size.y}px`;
      // a pilot region draws its own roads there (the field layer): no second set of lines on top. M-D231: only a tile
      // wholly inside a pilot box is skipped; one partly outside is drawn with its roads outside the box (the worker drops
      // the others), so no strip next to a pilot is left uncoloured
      const induk = ubinInduk(coords.z, coords.x, coords.y).filter(([x, y]) => !ubinDalamKotak(x, y, PILOT));
      if (!induk.length) { setTimeout(() => done(undefined, c), 0); return c; }
      // M-D231: a tile whose centre is in a pilot box (skipped before, new work) waits until the map is still, so it does
      // not compete with a pinch on the pilot map; the other tiles are asked for at once, as before
      Promise.all(induk.map(([x, y]) => { const [lat, lon] = pusatUbin(x, y); return inPilot(lat, lon) ? diam().then(() => minta(x, y)) : minta(x, y); })).then((ubin) => {
        const ctx = c.getContext('2d');
        if (ctx && hidup()) gambarAsap(ctx, ubin, coords, size.x, dpr, gaya);
        done(undefined, c);
      }, (e: Error) => done(e, c));
      return c;
    },
  });
  return new (Lapisan as unknown as new (o: L.GridLayerOptions) => L.GridLayer)({ minZoom: NATIONAL_MIN_ZOOM, maxZoom: 22, pane: 'overlayPane', ...UBIN_HEMAT });
}

/**
 * N-21: outside the pilot regions, at zoom 13 and closer, colour roads by vehicle exhaust computed on the phone (worker),
 * with a plain-words note (M-U15). M-U16: drawn on canvas tiles of a grid layer with the width and opacity of the pilot
 * roads of the same class and zoom (lib/nasional/gambarAsap.ts), instead of one Leaflet polyline per road. A z14 tile
 * whose centre lies in a pilot region is left to the pilot's own field layer. `onState` reports what is shown.
 */
export function useNationalExhaust(map: L.Map | null, enabled: boolean, onState?: (s: { aktif: boolean; ubin: number; ms: number[] }) => void,
  /** M-F103: what to colour by; a change redraws from the tiles already computed (nothing is computed again) */
  tampil: { pollutant: PollutantType; mode: RoadDisplayMode } = { pollutant: 'aqi', mode: 'traffic' }) {
  const tampilRef = useRef(tampil);
  tampilRef.current = tampil;
  const layerRef = useRef<L.GridLayer | null>(null);
  useEffect(() => { layerRef.current?.redraw(); }, [tampil.pollutant, tampil.mode]);
  useEffect(() => {
    if (!map || !enabled) return;
    const workers: Worker[] = [];
    const siap = new Map<string, UbinSiap>();
    const tunggu = new Map<string, { janji: Promise<UbinSiap>; jadi: (u: UbinSiap) => void }>();
    const ms: number[] = [];
    let antre: Array<[number, number, number]> = [];
    let terjadwal = false, idReq = 0, hidup = true;
    // M-D19: one road archive and one download per tile for both workers (each used to open its own)
    let ambilJalan: ReturnType<typeof buatAmbilJalan> | null = null;
    const ports: MessagePort[] = [];
    // M-D19: the first computed tile outside the pilots counts as the map's first draw, so what waits for it (the app
    // overlays, the pilot regions, the place pack) does not wait the 30-40 s fallback on a slow link
    let ditandai = false;

    // M-U18 (Tristan, 27 Nov): a note read once and closed with "Oke", not a label that stays on the map
    const { kontrol: label, ref: labelRef } = catatanSekali('asap_nasional', LABEL_ASAP_NASIONAL, { posisi: 'bottomright', atribut: 'data-asap-nasional' });
    let labelOn = false;

    // the place's solar hour (WIB/WITA/WIT alike) and the hour the result is kept under
    const jam = () => {
      const now = new Date(), c = map.getCenter();
      return { hourLocal: (now.getUTCHours() + Math.round(c.lng / 15) + 24) % 24, hourKey: now.toISOString().slice(0, 13) };
    };
    // M-F103: the kab/kota background PM2.5 of this hour, for 'Udara total' (loaded the first time that mode draws)
    let latarData: { l: LatarFile; kab: KabKota[] } | null = null, latarMuat = false;
    const latarUntuk = (key: string): number | null => {
      if (!latarData) return null;
      const [, x, y] = key.split('@')[0].split('/').map(Number);
      const [lat, lon] = pusatUbin(x, y);
      const k = kabKotaDiTitik(latarData.kab, lat, lon);
      return k ? (latarSini(latarData.l, k.slug)?.v ?? null) : null;
    };
    // M-D13: the kab/kota NO2 background (its own file, loaded the first time NO2 'Udara total' draws)
    let no2Data: { f: LatarNo2File; kab: KabKota[] } | null = null, no2Muat = false;
    const no2Untuk = (key: string): number | null => {
      if (!no2Data) return null;
      const [, x, y] = key.split('@')[0].split('/').map(Number);
      const [lat, lon] = pusatUbin(x, y);
      const k = kabKotaDiTitik(no2Data.kab, lat, lon);
      return k ? no2Sini(no2Data.f, k.slug) : null;
    };
    let layer: L.GridLayer | null = null;
    const muatNo2 = () => {
      if (no2Muat) return;
      no2Muat = true;
      Promise.all([
        fetch(`${fieldBase()}/v/nasional/latar_no2.json`).then((r) => (r.ok ? (r.json() as Promise<LatarNo2File>) : null)).catch(() => null),
        muatIndeksKabKota(fieldBase()).catch(() => [] as KabKota[]),
      ]).then(([f, kab]) => {
        if (!hidup || !f) { no2Muat = false; return; }
        no2Data = { f, kab };
        for (const [k, u] of siap) u.latarNo2 = no2Untuk(k);
        layer?.redraw();
      });
    };
    const muatLatar = () => {
      if (latarMuat) return;
      latarMuat = true;
      Promise.all([
        fetch(`${fieldBase()}/v/nasional/latar.json`).then((r) => (r.ok ? (r.json() as Promise<LatarFile>) : null)).catch(() => null),
        muatIndeksKabKota(fieldBase()).catch(() => [] as KabKota[]),
      ]).then(([l, kab]) => {
        if (!hidup || !l) return;
        latarData = { l, kab };
        for (const [k, u] of siap) u.latar = latarUntuk(k);
        layer?.redraw();
      });
    };
    const terima = (ev: MessageEvent<{ id: number; tile?: AsapPeta; done?: boolean }>) => {
      const t = ev.data.tile;
      if (!t || !hidup) return;
      // M-D231: projected in the worker (siapkanUbin there), so the page does no per-point work
      const u: UbinSiap = { nx: t.nx, ny: t.ny, kotak: t.kotak, offs: t.offs, nox: t.nox, k: t.k };
      u.latar = latarUntuk(t.key);
      u.latarNo2 = no2Untuk(t.key);
      siap.set(t.key, u);
      if (!ditandai) {
        const c = map.getCenter();
        if (!inPilot(c.lat, c.lng)) { ditandai = true; markFieldDrawn(window); setTimeout(() => { if (hidup) window.dispatchEvent(new Event(FIELD_DRAWN_EVENT)); }, 50); }
      }
      if (siap.size > SIMPAN) siap.delete(siap.keys().next().value as string);
      ms.push(Math.round(t.ms));
      tunggu.get(t.key)?.jadi(u);
      tunggu.delete(t.key);
      // what was drawn and how long each tile took, for the speed check (data-ubin, data-ms)
      if (labelRef.el) { labelRef.el.dataset.ubin = String(siap.size); labelRef.el.dataset.ms = ms.join(','); }
      onState?.({ aktif: true, ubin: siap.size, ms });
    };
    const kirim = () => {
      terjadwal = false;
      if (!hidup || !antre.length) return;
      // up to four workers on phones with the cores for it (M-D215): the tiles of a screen are computed side by side
      const n = jumlahWorkerAsap(navigator.hardwareConcurrency);
      while (workers.length < n) {
        const w = new Worker(new URL('../../workers/asapNasional.worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = terima;
        ambilJalan ??= (() => { const pm = new PMTiles(jalanNasionalUrl(fieldBase())); return buatAmbilJalan((z, x, y) => pm.getZxy(z, x, y).then((r) => (r ? r.data : null))); })();
        const ambil = ambilJalan;
        const ch = new MessageChannel();
        ch.port1.onmessage = (e: MessageEvent<{ i: number; z: number; x: number; y: number }>) => {
          const { i, z, x, y } = e.data;
          ambil(z, x, y).catch(() => null).then((b) => {
            const copy = b ? b.slice(0) : null; // each worker gets its own copy; the page keeps the original for the other
            ch.port1.postMessage({ i, buf: copy }, copy ? [copy] : []);
          });
        };
        ports.push(ch.port1);
        w.postMessage({ type: 'jalan', port: ch.port2 }, [ch.port2]);
        workers.push(w);
      }
      const { hourLocal, hourKey } = jam();
      const semua = antre; antre = [];
      workers.forEach((w, j) => {
        const bagian = semua.filter((_, i) => i % workers.length === j);
        if (bagian.length) w.postMessage({ id: ++idReq, base: fieldBase(), tiles: bagian, hourLocal, hourKey, lewati: PILOT } satisfies AsapReq);
      });
    };
    /** The computed z14 tile x/y of this hour: from memory, on its way, or asked from a worker with the others of this tick. */
    const minta = (x: number, y: number): Promise<UbinSiap> => {
      const key = `${UBIN_ASAP_Z}/${x}/${y}@${jam().hourKey}`;
      const ada = siap.get(key);
      if (ada) return Promise.resolve(ada);
      let t = tunggu.get(key);
      if (!t) {
        let jadi!: (u: UbinSiap) => void;
        const janji = new Promise<UbinSiap>((r) => { jadi = r; });
        t = { janji, jadi };
        tunggu.set(key, t);
        antre.push([UBIN_ASAP_Z, x, y]);
        if (!terjadwal) { terjadwal = true; setTimeout(kirim, 0); }
      }
      return t.janji;
    };
    const gaya = (kelas: number, nox: number, z: number, latar?: number | null, latarNo2?: number | null) => {
      const hw = KODE_KELAS[kelas] ?? 'residential';
      const { pollutant, mode } = tampilRef.current;
      if (mode === 'total') { if (pollutant === 'no2') muatNo2(); else muatLatar(); }
      const color = warnaNasional(pollutant, mode, nox, latar, latarNo2);
      return color ? { color, weight: weightFor(hw, z), opacity: opacityFor(hw, z, 0.9) } : null;
    };

    // M-D231: still = no pinch, zoom or pan for 400 ms
    const tenang = buatTungguDiam(400);
    const gerakMulai = () => tenang.mulai(), gerakSelesai = () => tenang.selesai();
    map.on('movestart zoomstart', gerakMulai);
    map.on('moveend zoomend', gerakSelesai);
    layer = lapisanAsap(minta, gaya, () => hidup, () => tenang.diam());
    layer.addTo(map);
    layerRef.current = layer;

    const perbarui = () => {
      const c = map.getCenter();
      const aktif = map.getZoom() >= NATIONAL_MIN_ZOOM && !inPilot(c.lat, c.lng);
      if (aktif && !labelOn) { label.addTo(map); labelOn = true; }
      if (!aktif && labelOn) { label.remove(); labelOn = false; labelRef.el = null; onState?.({ aktif: false, ubin: 0, ms }); }
    };
    map.on('moveend', perbarui);
    perbarui();
    return () => {
      hidup = false;
      map.off('moveend', perbarui);
      map.off('movestart zoomstart', gerakMulai);
      map.off('moveend zoomend', gerakSelesai);
      tenang.hapus();
      layer?.remove();
      layerRef.current = null;
      if (labelOn) label.remove();
      workers.forEach((w) => w.terminate());
      ports.forEach((q) => q.close());
    };
  }, [map, enabled, onState]);
}
