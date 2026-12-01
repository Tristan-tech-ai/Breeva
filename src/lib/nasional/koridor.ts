/**
 * M-F02 (Tristan, 30 Nov: "rute yang jaraknya jauh tidak mau terbentuk"): the z14 road tiles a route outside the pilot
 * regions needs. Until 30 Nov this was the whole box around start and destination, so the tile count grew with the
 * square of the distance and walks were capped at 6 km; a corridor along the straight line grows with the distance
 * itself, so a 25 km trip needs about as many tiles as the old box of a 9 km one. Pure, tested.
 */
import { tileOf } from './mvt';

export interface Titik { lat: number; lng: number }

/**
 * Most z14 tiles a route may compute on the phone: a 20 km trip needs about 28, a 40 km motor trip about 55
 * (bench D:/breeva-ml-data/field/reports/m_f02_bangku_koridor.json).
 */
export const MAKS_UBIN_RUTE = 64;

/** Half width of the corridor, metres: room for a route to bend around rivers and blocks, wider for longer trips. */
export function lebarKoridorM(jarakM: number): number {
  return Math.min(1800, Math.max(900, 0.08 * jarakM + 700));
}

/** Margin of the old box around start and destination, degrees (about 700 m). */
const TEPI_KOTAK = 0.0065;

/** The z14 tiles of the box around both ends with a margin (the pre-30 Nov way; fewer tiles for short trips). */
export function ubinKotak(a: Titik, b: Titik, z = 14): Array<[number, number, number]> {
  const [x0, y0] = tileOf(Math.min(a.lng, b.lng) - TEPI_KOTAK, Math.max(a.lat, b.lat) + TEPI_KOTAK, z);
  const [x1, y1] = tileOf(Math.max(a.lng, b.lng) + TEPI_KOTAK, Math.min(a.lat, b.lat) - TEPI_KOTAK, z);
  const out: Array<[number, number, number]> = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push([z, x, y]);
  return out;
}

/** The tiles a route needs: the corridor or the box, whichever has fewer tiles. */
export function ubinRute(a: Titik, b: Titik): Array<[number, number, number]> {
  const k = ubinKoridor(a, b), x = ubinKotak(a, b);
  return k.length < x.length ? k : x;
}

const RAD = Math.PI / 180;
const R_BUMI = 6371008.8;

/** Bounds of tile (z, x, y) in degrees. */
function batasUbin(z: number, x: number, y: number): { w: number; e: number; n: number; s: number } {
  const k = 2 ** z;
  const lon = (i: number) => (i / k) * 360 - 180;
  const lat = (j: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / k))) / RAD;
  return { w: lon(x), e: lon(x + 1), n: lat(y), s: lat(y + 1) };
}

/** Distance in metres from point p to the segment a-b, in a local flat frame around a. */
function jarakKeRuas(p: Titik, a: Titik, b: Titik): number {
  const cosL = Math.cos(a.lat * RAD);
  const ax = 0, ay = 0;
  const bx = (b.lng - a.lng) * cosL, by = b.lat - a.lat;
  const px = (p.lng - a.lng) * cosL, py = p.lat - a.lat;
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - t * dx, py - t * dy) * RAD * R_BUMI;
}

/** Straight-line distance in metres. */
export function jarakM(a: Titik, b: Titik): number {
  const x = (b.lng - a.lng) * RAD * Math.cos(((a.lat + b.lat) / 2) * RAD), y = (b.lat - a.lat) * RAD;
  return R_BUMI * Math.hypot(x, y);
}

/**
 * The z14 tiles within the corridor around the segment from a to b: every tile whose nearest point lies within the
 * corridor's half width of the segment. Ordered from a to b, so the tiles near the start are computed first.
 */
export function ubinKoridor(a: Titik, b: Titik, z = 14): Array<[number, number, number]> {
  const lebar = lebarKoridorM(jarakM(a, b));
  const dLat = lebar / (RAD * R_BUMI);
  const dLng = dLat / Math.max(0.2, Math.cos(((a.lat + b.lat) / 2) * RAD));
  const [x0, y0] = tileOf(Math.min(a.lng, b.lng) - dLng, Math.max(a.lat, b.lat) + dLat, z);
  const [x1, y1] = tileOf(Math.max(a.lng, b.lng) + dLng, Math.min(a.lat, b.lat) - dLat, z);
  const out: Array<{ t: [number, number, number]; urut: number }> = [];
  const panjang = jarakM(a, b) || 1;
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      const u = batasUbin(z, x, y);
      // nearest point of the tile to the segment: test the centre and the four corners, take the smallest distance
      const titik: Titik[] = [
        { lat: (u.n + u.s) / 2, lng: (u.w + u.e) / 2 },
        { lat: u.n, lng: u.w }, { lat: u.n, lng: u.e }, { lat: u.s, lng: u.w }, { lat: u.s, lng: u.e },
      ];
      let d = Infinity;
      for (const p of titik) d = Math.min(d, jarakKeRuas(p, a, b));
      // a segment end inside the tile, or the segment crossing it, gives 0 at the corners only when it passes one:
      // also accept a tile that contains either end
      const memuat = (p: Titik) => p.lat <= u.n && p.lat >= u.s && p.lng >= u.w && p.lng <= u.e;
      if (d <= lebar || memuat(a) || memuat(b) || melintas(u, a, b)) {
        const c = { lat: (u.n + u.s) / 2, lng: (u.w + u.e) / 2 };
        out.push({ t: [z, x, y], urut: jarakM(a, c) / panjang });
      }
    }
  }
  out.sort((p, q) => p.urut - q.urut);
  return out.map((o) => o.t);
}

/** True when the segment a-b crosses the tile's box (a long tile with no corner near the line). */
function melintas(u: { w: number; e: number; n: number; s: number }, a: Titik, b: Titik): boolean {
  let t0 = 0, t1 = 1;
  const dx = b.lng - a.lng, dy = b.lat - a.lat;
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, a.lng - u.w) && clip(dx, u.e - a.lng) && clip(-dy, a.lat - u.s) && clip(dy, u.n - a.lat) && t0 <= t1;
}

/**
 * M-F123 (Tristan 1 Des, rice fields of Bali: "tidak ada jalan yang menyambungkan kedua titik"): when the corridor's roads
 * do not join the two ends (rural roads run along ridges, the link between two of them can lie kilometres to the side),
 * the box around both ends with a wide margin: max(2.5 km, half the distance), narrowed until it fits MAKS_UBIN_RUTE.
 * In rural Bali a car router needs 9-24 km between points 1.9-4.6 km apart (OSRM, 1 Des), so the worker tries the
 * corridor, this box, then the widest box that fits (TAHAP_LEBAR).
 */
export function ubinRuteLebar(a: Titik, b: Titik, tepiAwalM?: number, z = 14): Array<[number, number, number]> {
  const d = jarakM(a, b);
  for (let tepiM = tepiAwalM ?? Math.max(2500, 0.5 * d); tepiM >= 900; tepiM *= 0.85) {
    const dLat = tepiM / (RAD * R_BUMI);
    const dLng = dLat / Math.max(0.2, Math.cos(((a.lat + b.lat) / 2) * RAD));
    const [x0, y0] = tileOf(Math.min(a.lng, b.lng) - dLng, Math.max(a.lat, b.lat) + dLat, z);
    const [x1, y1] = tileOf(Math.max(a.lng, b.lng) + dLng, Math.min(a.lat, b.lat) - dLat, z);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAKS_UBIN_RUTE) continue;
    const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
    const out: Array<{ t: [number, number, number]; jauh: number }> = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const bb = batasUbin(z, x, y);
      out.push({ t: [z, x, y], jauh: jarakM(mid, { lat: (bb.n + bb.s) / 2, lng: (bb.w + bb.e) / 2 }) });
    }
    return out.sort((p, q) => p.jauh - q.jauh).map((o) => o.t);
  }
  return ubinRute(a, b);
}

/** The tile sets a route outside the pilots tries in turn, each only when the one before joins no road between the ends. */
export function tahapUbinRute(a: Titik, b: Titik): Array<Array<[number, number, number]>> {
  const tahap = [ubinRute(a, b), ubinRuteLebar(a, b), ubinRuteLebar(a, b, 12000)];
  return tahap.filter((t, i) => i === 0 || t.length > tahap[i - 1].length);
}
