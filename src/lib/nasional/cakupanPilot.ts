/**
 * M-D231 (3 Dec 2026): where a pilot region really draws its own roads (built from the road packs by
 * vayu/field/cakupan_pilot.py into cakupanPilotData.ts, cells of 0.001 degree). The national exhaust layer leaves only these places to the pilot:
 * the Kota Bogor pack holds only Kota Bogor, so most of its bounding box (Nanggewer, Cimandala, Karadenan, Sentul in
 * Kabupaten Bogor) was coloured by neither layer while the whole box was skipped (Tristan's photo, 3 Dec). Pure.
 */
import { CAKUPAN_PILOT } from './cakupanPilotData';

interface WilayahJson { nama: string; lon0: number; lat0: number; nx: number; ny: number; baris: number[][] }
interface Peta { nama: string; lon0: number; lat0: number; nx: number; ny: number; sel: number; bit: Uint8Array }

/** Decodes the covered runs of every row into one byte per cell. */
export function bacaCakupan(f: { sel: number; wilayah: WilayahJson[] }): Peta[] {
  return f.wilayah.map((w) => {
    const bit = new Uint8Array(w.nx * w.ny);
    w.baris.forEach((r, y) => { for (let i = 0; i + 1 < r.length; i += 2) bit.fill(1, y * w.nx + r[i], y * w.nx + r[i] + r[i + 1]); });
    return { nama: w.nama, lon0: w.lon0, lat0: w.lat0, nx: w.nx, ny: w.ny, sel: f.sel, bit };
  });
}

const PETA = bacaCakupan(CAKUPAN_PILOT);

/** True when a pilot draws the roads at this point (its cell holds a pilot road), so the national layer leaves it. */
export function diCakupanPilot(lon: number, lat: number, peta: readonly Peta[] = PETA): boolean {
  for (const p of peta) {
    const x = Math.floor((lon - p.lon0) / p.sel), y = Math.floor((lat - p.lat0) / p.sel);
    if (x >= 0 && x < p.nx && y >= 0 && y < p.ny && p.bit[y * p.nx + x]) return true;
  }
  return false;
}

/** True when every cell under the tile (x, y, z) is covered: only then the national layer need not draw the tile at all. */
export function ubinTertutupPilot(x: number, y: number, z = 14, peta: readonly Peta[] = PETA): boolean {
  const n = 2 ** z;
  const lonW = (x / n) * 360 - 180, lonE = ((x + 1) / n) * 360 - 180;
  const lat = (yy: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / n))) * 180) / Math.PI;
  const latN = lat(y), latS = lat(y + 1);
  for (const p of peta) {
    const x0 = Math.floor((lonW - p.lon0) / p.sel), x1 = Math.floor((lonE - p.lon0) / p.sel);
    const y0 = Math.floor((latS - p.lat0) / p.sel), y1 = Math.floor((latN - p.lat0) / p.sel);
    if (x0 < 0 || y0 < 0 || x1 >= p.nx || y1 >= p.ny) continue;
    let semua = true;
    for (let yy = y0; yy <= y1 && semua; yy++) for (let xx = x0; xx <= x1; xx++) if (!p.bit[yy * p.nx + xx]) { semua = false; break; }
    if (semua) return true;
  }
  return false;
}
