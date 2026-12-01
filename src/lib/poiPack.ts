/**
 * POI packs (F1-69): every named place of a field region from Overture Maps places and OpenStreetMap, built by
 * scripts/field/build_poi_pack.py and served from the field CDN (tiles/poi/<release>/<region>.json, brotli). Inside a
 * region the map's POI layer reads the pack instead of the Geoapify proxy, which returned at most 100 places per view and
 * left the map incomplete (Tristan, 18 Nov 2026); the pack is also saved with the region for offline use.
 */
import type { POI } from './poi-api';
import { ROUTE_CACHE, cachedBytes } from './route/assets';

// .1 = pack revision 19 Nov (X-W41: mislocated institutions dropped); .2 = 2 Dec (M-D10: train stations and government
// offices from Overture and OSM, which the search used to add from poiTambahan.ts); Overture release 2026-10-21.0
export const POI_RELEASE = '2026-10-21.2';
/** M-D10: a region saved for offline use before an update holds an older pack; it is read when the current one cannot be. */
export const POI_RELEASE_LAMA = ['2026-10-21.1'];
export const POI_ATTRIBUTION = 'Tempat: <a href="https://overturemaps.org">Overture Maps</a> (Meta, Microsoft, Foursquare, AllThePlaces dkk.) dan &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/** One pack as stored: [name, category index, lat*1e5, lng*1e5, address]. */
export interface PoiPackFile { format: 'breeva_poi'; v: 1; region: string; release: string; cats: string[]; pois: Array<[string, number, number, number, string]> }

export function poiPackUrl(base: string, region: string, release = POI_RELEASE): string {
  return `${base}/tiles/poi/${release}/${region}.json`;
}

/** The pack as POI objects (types: the category and its parents, as the Geoapify results carried them). */
export function decodePoiPack(f: PoiPackFile): POI[] {
  if (f.format !== 'breeva_poi' || f.v !== 1) throw new Error('bukan paket POI Breeva v1');
  const types = f.cats.map((c) => c.split('.').map((_, i, a) => a.slice(0, a.length - i).join('.')));
  return f.pois.map(([name, ci, lat, lng, addr], i) => {
    const cat = f.cats[ci];
    return {
      id: `poi-${f.region}-${i}`,
      name,
      category: cat.split('.')[0],
      subcategory: cat.split('.').slice(0, 2).join('.'),
      coordinate: { lat: lat / 1e5, lng: lng / 1e5 },
      address: addr || undefined,
      types: types[ci],
    };
  });
}

/** POIs inside the box; with categories (Geoapify-style paths, comma lists allowed) only those or their children. */
export function poisInRect(pois: POI[], b: { south: number; west: number; north: number; east: number }, categories?: string): POI[] {
  const wanted = (categories ?? '').split(',').map((c) => c.trim()).filter(Boolean);
  return pois.filter((p) => p.coordinate.lat >= b.south && p.coordinate.lat <= b.north && p.coordinate.lng >= b.west && p.coordinate.lng <= b.east
    && (!wanted.length || (p.types ?? []).some((t) => wanted.some((w) => t === w || t.startsWith(w + '.')))));
}

// Indonesian names of the pack categories, for search results and place cards (most specific first)
const LABELS: Array<[string, string]> = [
  ['catering.fast_food', 'Makanan cepat saji'], ['catering.cafe', 'Kafe'], ['catering.bar', 'Bar'], ['catering', 'Rumah makan'],
  ['accommodation.hotel', 'Hotel'], ['accommodation', 'Penginapan'],
  ['commercial.supermarket', 'Swalayan'], ['commercial.convenience', 'Minimarket'], ['commercial.shopping_mall', 'Mal'],
  ['commercial.department_store', 'Toserba'], ['commercial.marketplace', 'Pasar'], ['commercial.clothing', 'Toko pakaian'],
  ['commercial.electronics', 'Toko elektronik'], ['commercial.food_and_drink', 'Toko makanan'], ['commercial', 'Toko'],
  ['religion.place_of_worship.islam', 'Masjid atau musala'], ['religion.place_of_worship.hinduism', 'Pura'],
  ['religion.place_of_worship.christianity', 'Gereja'], ['religion.place_of_worship.buddhism', 'Vihara atau klenteng'], ['religion', 'Tempat ibadah'],
  ['service.financial.atm', 'ATM'], ['service.financial.bank', 'Bank'], ['service.vehicle.fuel', 'SPBU'], ['service.police', 'Polisi'],
  ['education.kindergarten', 'TK atau PAUD'], ['education.university', 'Kampus'], ['education.college', 'Kampus'],
  ['education.library', 'Perpustakaan'], ['education', 'Sekolah'],
  ['healthcare.hospital', 'Rumah sakit'], ['healthcare.pharmacy', 'Apotek'], ['healthcare.dentist', 'Dokter gigi'], ['healthcare.clinic', 'Klinik'], ['healthcare', 'Fasilitas kesehatan'],
  ['leisure.playground', 'Taman bermain'], ['leisure.fitness', 'Pusat kebugaran'], ['leisure.swimming', 'Kolam renang'],
  ['leisure.sport', 'Tempat olahraga'], ['leisure', 'Taman'],
  ['entertainment.museum', 'Museum'], ['entertainment.cinema', 'Bioskop'], ['entertainment', 'Hiburan'],
  ['tourism.sights', 'Situs bersejarah'], ['tourism', 'Tempat wisata'],
  ['public_transport.train', 'Stasiun kereta'], ['public_transport', 'Halte atau terminal'], ['service.government', 'Kantor pemerintah'],
];

/** M-F37: the search-only places of a region (OSM stations and government offices the pack lacks), as POI objects. */
export function tambahanPoi(region: string, rows: Array<[string, string, number, number]>): POI[] {
  return rows.map(([name, cat, lat, lng], i) => ({
    id: `tambahan-${region}-${i}`,
    name,
    category: cat.split('.')[0],
    subcategory: cat.split('.').slice(0, 2).join('.'),
    coordinate: { lat: lat / 1e5, lng: lng / 1e5 },
    types: cat.split('.').map((_, k, a) => a.slice(0, a.length - k).join('.')),
  }));
}

const gabungan = new WeakMap<POI[], POI[]>();
/**
 * M-F37 (uji cari juri di Bogor, 1 Des): "Stasiun Bogor" found two minimarkets and "Balai Kota Bogor" the mosque beside
 * it, because the pack has no rail or government category. The search reads the pack plus these places (loaded on the
 * first search, kept per pack array so the names are normalised once); the map's POI layer keeps the pack alone.
 */
export async function denganTambahan(pois: POI[], region: string): Promise<POI[]> {
  const ada = gabungan.get(pois);
  if (ada) return ada;
  // M-D10: packs from 2 Dec carry stations and government offices themselves; only an older pack (saved offline before
  // the update) still needs these places
  if (pois.some((p) => p.subcategory === 'service.government' || p.subcategory === 'public_transport.train')) {
    gabungan.set(pois, pois);
    return pois;
  }
  const { TEMPAT_TAMBAHAN } = await import('./poiTambahan');
  const g = [...pois, ...tambahanPoi(region, TEMPAT_TAMBAHAN[region] ?? [])];
  gabungan.set(pois, g);
  return g;
}

/** Indonesian label of a category path ("catering.cafe" -> "Kafe"); "Tempat" when unknown. */
export function poiCategoryLabel(cat: string | undefined): string {
  if (!cat) return 'Tempat';
  const hit = LABELS.find(([k]) => cat === k || cat.startsWith(k + '.'));
  return hit ? hit[1] : 'Tempat';
}

/** Lowercase, without accents and punctuation, single spaces ("Kopi TUKU - Pajajaran" -> "kopi tuku pajajaran"). */
export function normName(s: string): string {
  return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** N-47: normalised names of a pack, made once per pack (normalising 37,548 names on every keystroke was one 410 ms task
 * on a slow phone) and kept as long as the pack array lives. */
const namaNormal = new WeakMap<POI[], { n: string[]; nc: string[] }>();
function normalPack(pois: POI[]) {
  let c = namaNormal.get(pois);
  if (!c) {
    const n = pois.map((p) => normName(p.name));
    c = { n, nc: n.map((x) => x.replace(/ /g, '')) };
    namaNormal.set(pois, c);
  }
  return c;
}

/**
 * Places of a pack whose name matches the query (F1-71): the whole name starting with it first, then a word starting
 * with it, then the text anywhere, then the text without spaces; within a rank the nearest to `near` first. Works without internet once the pack is
 * saved with the region.
 */
export function searchPoiPack(pois: POI[], query: string, near?: { lat: number; lng: number }, max = 8): POI[] {
  const q = normName(query);
  if (q.length < 2) return [];
  const qc = q.replace(/ /g, '');
  const norm = normalPack(pois);
  const scored: Array<{ p: POI; n: string; rank: number; d: number }> = [];
  for (let i = 0; i < pois.length; i++) {
    const p = pois[i];
    const n = norm.n[i];
    const nc = norm.nc[i];
    // spaces differ between sources ("Swiss-Belhotel" and "Swissbel Hotel"): compare without spaces as well
    // rank 4 (X-W47): the query is the full name with words the source left out, e.g. "Inna Bali Heritage" for the hotel
    // the source lists as "Inna Bali" (Jalan Veteran 3); only names of two words or more, so "Bali" alone never matches.
    const rank = n.startsWith(q) || nc.startsWith(qc) ? 0 : (' ' + n).includes(' ' + q) ? 1 : n.includes(q) ? 2 : nc.includes(qc) ? 3
      : n.includes(' ') && n.length >= 6 && q.startsWith(n + ' ') ? 4 : -1;
    if (rank < 0) continue;
    const d = near ? (p.coordinate.lat - near.lat) ** 2 + ((p.coordinate.lng - near.lng) * Math.cos((near.lat * Math.PI) / 180)) ** 2 : 0;
    // M-F37: the exact name first ("Stasiun Bogor" before "Stasiun Bogor Paledang", which was a few metres nearer)
    scored.push({ p, n, rank: n === q || nc === qc ? -0.5 : rank, d });
  }
  scored.sort((a, b) => a.rank - b.rank || a.d - b.d || a.p.name.length - b.p.name.length);
  // one result per place: the same name within about 300 m is the same place mapped twice (two sources or two features)
  const out: Array<{ p: POI; n: string }> = [];
  for (const s of scored) {
    if (out.length >= max) break;
    if (out.some((o) => o.n === s.n && Math.abs(o.p.coordinate.lat - s.p.coordinate.lat) < 0.003 && Math.abs(o.p.coordinate.lng - s.p.coordinate.lng) < 0.003)) continue;
    out.push(s);
  }
  return out.map((o) => o.p);
}

const loaded = new Map<string, Promise<POI[]>>();
const jeda = () => new Promise<void>((r) => setTimeout(r, 0));
const POTONG = 4000;

/** N-47: decode a pack and normalise its names in slices of POTONG places, yielding between slices, so the page keeps
 * answering while a 37,548-place pack is prepared (one 390 ms task on a slow phone before). */
export async function siapkanPack(f: PoiPackFile): Promise<POI[]> {
  const out: POI[] = [];
  for (let i = 0; i < f.pois.length; i += POTONG) {
    out.push(...decodePoiPack({ ...f, pois: f.pois.slice(i, i + POTONG) }).map((p, k) => ({ ...p, id: `poi-${f.region}-${i + k}` })));
    await jeda();
  }
  const n: string[] = [];
  for (let i = 0; i < out.length; i += POTONG) {
    for (const p of out.slice(i, i + POTONG)) n.push(normName(p.name));
    await jeda();
  }
  namaNormal.set(out, { n, nc: n.map((x) => x.replace(/ /g, '')) });
  return out;
}

/** The decoded pack of a region, once per page (cache first, so a saved region works offline). */
export function loadPoiPack(base: string, region: string, fetchBytes: typeof cachedBytes = cachedBytes): Promise<POI[]> {
  const url = poiPackUrl(base, region);
  let p = loaded.get(url);
  if (!p) {
    const baca = (u: string) => fetchBytes(u, { cacheFirst: true }).then((b) => siapkanPack(JSON.parse(new TextDecoder().decode(b)) as PoiPackFile));
    // M-D10: without internet, a region saved before the pack update still has the older release in its cache
    p = baca(url).catch(async (e) => {
      for (const r of POI_RELEASE_LAMA) { try { return await baca(poiPackUrl(base, region, r)); } catch { /* next */ } }
      throw e;
    });
    p.catch(() => loaded.delete(url)); // a failed load may be tried again later
    loaded.set(url, p);
  }
  return p;
}

export { ROUTE_CACHE as POI_CACHE };
