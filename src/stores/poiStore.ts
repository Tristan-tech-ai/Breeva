import { create } from 'zustand';
import type { POI } from '../lib/poi-api';
import { getPOIsInRect } from '../lib/poi-api';
// M-D24: the merchant query loads the account client only when it runs (never for a guest)
const merchantsNear = (lat: number, lng: number, km: number) => import('../lib/supabase').then(({ db }) => db.getNearbyMerchants(lat, lng, km));
import { isGuest } from './guestStore';
import { diagStart, diagEnd, diagLog, diagFetchSummary } from '../lib/poi-diagnostics';

// ── Tile math (slippy-map convention) ────────────────────────────────

/** Base fetch zoom for wide coverage */
const FETCH_ZOOM = 14;
/** Detail fetch zoom — used for deep zoom to get full POI density */
const DETAIL_ZOOM = 16;
const TILE_BUFFER = 0;
const MAX_TILES_PER_FETCH = 16;
/** Zoom level at which detail fetching kicks in */
const DETAIL_ZOOM_THRESHOLD = 17;

function lng2tile(lng: number, z: number): number {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, z));
}

function lat2tile(lat: number, z: number): number {
  return Math.floor(
    ((1 -
      Math.log(
        Math.tan((lat * Math.PI) / 180) +
          1 / Math.cos((lat * Math.PI) / 180),
      ) /
        Math.PI) /
      2) *
      Math.pow(2, z),
  );
}

function tile2lng(x: number, z: number): number {
  return (x / Math.pow(2, z)) * 360 - 180;
}

function tile2lat(y: number, z: number): number {
  const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, z);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function tileKey(x: number, y: number, z: number = FETCH_ZOOM): string {
  return `${z}_${x}_${y}`;
}

/** SW/NE bounds of a tile */
function tileBounds(x: number, y: number, z: number = FETCH_ZOOM): { west: number; south: number; east: number; north: number } {
  return {
    west: tile2lng(x, z),
    south: tile2lat(y + 1, z),
    east: tile2lng(x + 1, z),
    north: tile2lat(y, z),
  };
}

// ── Per-filter cache entry ─────────────────────────────────────────

interface FilterCacheEntry {
  allPOIs: Map<string, POI>;
  fetchedTiles: Set<string>;
}

// ── Types ────────────────────────────────────────────────────────────

interface POIStoreState {
  /** Master POI registry — keyed by poi.id */
  allPOIs: Map<string, POI>;
  /** Tiles that are already fetched or in-flight */
  fetchedTiles: Set<string>;
  /** Tiles currently being fetched (to avoid duplicate requests) */
  inflightTiles: Set<string>;
  /** Serial bumped whenever allPOIs changes (to trigger Supercluster reindex) */
  serial: number;
  /** Active category filter string (Geoapify format) or null */
  activeFilter: string | null;
  /** Fetch generation — bumped on filter change to invalidate stale in-flight requests */
  _fetchGen: number;
  /** Per-filter cache — stores POIs + tiles for previously visited filters */
  _filterCache: Map<string, FilterCacheEntry>;
  /** Last merchant fetch center (to avoid re-fetching for small pans) */
  _lastMerchantCenter: { lat: number; lng: number } | null;

  /** Compute tile keys covering a viewport, fetch any new ones */
  fetchForViewport: (bounds: L.LatLngBounds, zoom: number, filterCats?: string[]) => void;
  /** Change active filter — clears all POI data and refetches */
  setFilter: (filter: string | null, filterCats?: string[]) => void;
  /** Get a flat array snapshot of all known POIs */
  getPOIArray: () => POI[];
}

export const usePoiStore = create<POIStoreState>((set, get) => ({
  allPOIs: new Map(),
  fetchedTiles: new Set(),
  inflightTiles: new Set(),
  serial: 0,
  activeFilter: null,
  _fetchGen: 0,
  _filterCache: new Map(),
  _lastMerchantCenter: null,

  fetchForViewport(bounds, zoom, filterCats) {
    if (zoom < 14) return;

    const { fetchedTiles, inflightTiles } = get();

    // Always fetch base z14 tiles
    const fetchAtZoom = (z: number) => {
      const xMin = lng2tile(bounds.getWest(), z) - TILE_BUFFER;
      const xMax = lng2tile(bounds.getEast(), z) + TILE_BUFFER;
      const yMin = lat2tile(bounds.getNorth(), z) - TILE_BUFFER;
      const yMax = lat2tile(bounds.getSouth(), z) + TILE_BUFFER;

      const tiles: { x: number; y: number; key: string; z: number }[] = [];
      for (let x = xMin; x <= xMax; x++) {
        for (let y = yMin; y <= yMax; y++) {
          const key = tileKey(x, y, z);
          if (!fetchedTiles.has(key) && !inflightTiles.has(key)) {
            tiles.push({ x, y, key, z });
          }
        }
      }
      return tiles;
    };

    let tilesToFetch = fetchAtZoom(FETCH_ZOOM);

    // At deep zoom, also fetch z16 detail tiles for full density
    if (zoom >= DETAIL_ZOOM_THRESHOLD) {
      const detailTiles = fetchAtZoom(DETAIL_ZOOM);
      tilesToFetch = [...tilesToFetch, ...detailTiles];
    }

    if (tilesToFetch.length === 0) return;

    // Cap tiles to prevent excessive API calls on very wide viewports
    if (tilesToFetch.length > MAX_TILES_PER_FETCH) {
      tilesToFetch.length = MAX_TILES_PER_FETCH;
    }

    diagLog('fetchForViewport', { tiles: tilesToFetch.length, zoom, filter: get().activeFilter });
    diagStart('fetch-cycle');

    // Mark as in-flight immediately
    const newInflight = new Set(inflightTiles);
    for (const t of tilesToFetch) newInflight.add(t.key);
    set({ inflightTiles: newInflight });

    const gen = get()._fetchGen;

    // ── Progressive flush: coalesce results arriving within the same frame ──
    // Instead of waiting for ALL tiles, we flush as tiles complete.
    // A rAF-based coalescion merges tiles finishing within the same frame.
    let pendingResults: Array<{ key: string; pois: POI[] }> = [];
    let flushScheduled = false;
    const tileTimings: number[] = [];

    const flushPending = () => {
      flushScheduled = false;
      if (get()._fetchGen !== gen || pendingResults.length === 0) return;

      diagStart('batch-apply');
      const batch = pendingResults;
      pendingResults = [];

      const state = get();
      const newAll = new Map(state.allPOIs);
      const newFetched = new Set(state.fetchedTiles);
      const newFlight = new Set(state.inflightTiles);

      for (const r of batch) {
        for (const poi of r.pois) newAll.set(poi.id, poi);
        newFetched.add(r.key);
        newFlight.delete(r.key);
      }

      // ── Bound memory ────────────────────────────────────────────────
      // A long dense-area session (panning across Jakarta) accumulates 10k+ POIs,
      // and every Supercluster reindex is O(n) over the whole set. When we exceed the
      // cap, evict POIs + their tiles that fall OUTSIDE a 3× expanded viewport, so the
      // working set stays bounded and revisiting a region simply refetches (cheap —
      // localStorage-cached now, edge-cached after Phase 3). Merchants are always kept
      // (few, high-value, sourced from Supabase not tiles).
      const POI_CAP = 4000;
      if (newAll.size > POI_CAP) {
        const latPad = bounds.getNorth() - bounds.getSouth();
        const lngPad = bounds.getEast() - bounds.getWest();
        const kw = bounds.getWest() - lngPad, ke = bounds.getEast() + lngPad;
        const ks = bounds.getSouth() - latPad, kn = bounds.getNorth() + latPad;

        for (const [id, poi] of newAll) {
          if ((poi as POI & { _isMerchant?: boolean })._isMerchant) continue;
          const c = poi.coordinate;
          if (c.lng < kw || c.lng > ke || c.lat < ks || c.lat > kn) newAll.delete(id);
        }
        // Drop fetched tiles fully outside the keep-box so revisiting refetches them.
        for (const key of [...newFetched]) {
          const [z, x, y] = key.split('_').map(Number);
          if (!Number.isFinite(z)) continue;
          const tb = tileBounds(x, y, z);
          if (tb.east < kw || tb.west > ke || tb.north < ks || tb.south > kn) newFetched.delete(key);
        }
      }

      set({
        allPOIs: newAll,
        fetchedTiles: newFetched,
        inflightTiles: newFlight,
        serial: state.serial + 1,
      });
      diagEnd('batch-apply', { tilesInBatch: batch.length, totalPOIs: newAll.size });
    };

    const scheduleFlush = () => {
      if (!flushScheduled) {
        flushScheduled = true;
        requestAnimationFrame(flushPending);
      }
    };

    // ── Demo: convert commercial POIs → eco_merchant with tiers + vouchers ─
    const DEMO_VOUCHERS: Array<{ title: string; discount: string; points: number; emoji: string }[]> = [
      [
        { title: 'Diskon 15% Semua Menu', discount: '15%', points: 50, emoji: '🍽️' },
        { title: 'Gratis Tote Bag Eco', discount: 'Free', points: 100, emoji: '👜' },
      ],
      [
        { title: 'Buy 1 Get 1 Minuman', discount: 'B1G1', points: 75, emoji: '🥤' },
        { title: 'Cashback 20% via Breeva', discount: '20%', points: 120, emoji: '💰' },
        { title: 'Free Dessert', discount: 'Free', points: 60, emoji: '🍰' },
      ],
      [
        { title: 'Diskon 10% untuk Member', discount: '10%', points: 30, emoji: '🏷️' },
        { title: 'Stempel Eco-Walker x2', discount: '2x', points: 40, emoji: '🌱' },
      ],
      [
        { title: 'Gratis Ongkir Eco-Delivery', discount: 'Free', points: 80, emoji: '🚲' },
        { title: 'Diskon 25% Produk Organik', discount: '25%', points: 150, emoji: '🥬' },
      ],
    ];
    const TIER_CYCLE: Array<{ tier: string; boost: number }> = [
      { tier: 'featured', boost: 3 },
      { tier: 'premium', boost: 2 },
      { tier: 'premium', boost: 2 },
      { tier: 'basic', boost: 1 },
      { tier: 'basic', boost: 1 },
      { tier: 'basic', boost: 1 },
    ];
    // Simple deterministic hash to pick ~1 commercial POI per tile
    const nameHash = (s: string) => {
      let h = 0;
      for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
      return Math.abs(h);
    };
    const convertCommercialToEco = (pois: POI[], tileKey: string): POI[] => {
      // Demo merchants are illustrative only — keep them SPARSE so the map isn't cluttered.
      // Convert in only ~1 of every 6 tiles, chosen deterministically by tile key so the
      // set is stable across pans (no flicker) and ~6× fewer than the old 1-per-tile.
      if (nameHash(tileKey) % 6 !== 0) return pois;
      // Pick any POI with a name to act as our demo merchant for this tile (avoid administrative boundaries)
      const commercials = pois.filter(p => p.name && p.category !== 'administrative');
      if (commercials.length === 0) return pois;
      // Pick the single best candidate per batch
      const picked = commercials.reduce((best, p) => nameHash(p.name) < nameHash(best.name) ? p : best);
      const pickedId = picked.id;
      const tierIdx = nameHash(picked.name);
      const cycle = TIER_CYCLE[tierIdx % TIER_CYCLE.length];
      const vouchers = DEMO_VOUCHERS[tierIdx % DEMO_VOUCHERS.length];
      return pois.map((poi) => {
        if (poi.id !== pickedId) return poi;
        return {
          ...poi,
          category: 'eco_merchant',
          types: ['eco_merchant', `eco_merchant.${(poi.subcategory || 'general').split('.').pop()}`],
          _isMerchant: true,
          _isDemo: true,
          _sponsorTier: cycle.tier,
          _priorityBoost: cycle.boost,
          _vouchers: vouchers,
        } as POI;
      });
    };

    const fetchTile = async (t: { x: number; y: number; key: string; z: number }) => {
      const t0 = performance.now();
      try {
        const bounds = tileBounds(t.x, t.y, t.z);
        const { pois } = await getPOIsInRect(bounds, filterCats);
        const elapsed = performance.now() - t0;
        tileTimings.push(elapsed);
        diagLog(`tile ${t.key}`, { ms: Math.round(elapsed), pois: pois.length });

        if (get()._fetchGen !== gen) return;
        pendingResults.push({ key: t.key, pois: convertCommercialToEco(pois, t.key) });
        scheduleFlush();
      } catch {
        diagLog(`tile ${t.key} FAILED`, { ms: Math.round(performance.now() - t0) });
        if (get()._fetchGen !== gen) return;
        const state = get();
        const nf = new Set(state.inflightTiles);
        nf.delete(t.key);
        set({ inflightTiles: nf });
      }
    };

    // Concurrency-limited execution (max 6 concurrent for faster saturation)
    const queue = [...tilesToFetch];
    let active = 0;
    const runNext = () => {
      while (active < 6 && queue.length > 0) {
        const t = queue.shift()!;
        active++;
        fetchTile(t).then(() => {
          active--;
          runNext();
          // Log summary when all tiles are done
          if (active === 0 && queue.length === 0) {
            diagEnd('fetch-cycle', { totalTiles: tilesToFetch.length });
            diagFetchSummary({
              totalTiles: tilesToFetch.length,
              cachedTiles: tilesToFetch.length - tileTimings.length,
              networkTiles: tileTimings.length,
              tileTimings,
              totalMs: tileTimings.length > 0 ? Math.max(...tileTimings) : 0,
            });
          }
        });
      }
    };
    runNext();

    // ── Fetch merchants from Supabase alongside POI tiles ─────────
    const centerLat = (bounds.getNorth() + bounds.getSouth()) / 2;
    const centerLng = (bounds.getEast() + bounds.getWest()) / 2;
    const lastCenter = get()._lastMerchantCenter;
    // Skip if center hasn't moved much (< ~500m)
    const moved = !lastCenter ||
      Math.abs(centerLat - lastCenter.lat) > 0.004 ||
      Math.abs(centerLng - lastCenter.lng) > 0.004;

    // Merchants come from the account database: not fetched in guest mode.
    if (moved && !isGuest()) {
      set({ _lastMerchantCenter: { lat: centerLat, lng: centerLng } });
      // Compute radius from viewport bounds (diagonal / 2 in km, min 2km)
      const latSpan = bounds.getNorth() - bounds.getSouth();
      const lngSpan = bounds.getEast() - bounds.getWest();
      const diagKm = Math.sqrt(latSpan ** 2 + lngSpan ** 2) * 111;
      const radiusKm = Math.max(2, Math.min(diagKm / 2, 50));

      merchantsNear(centerLat, centerLng, radiusKm).then(({ data: merchants }) => {
        if (!merchants || merchants.length === 0 || get()._fetchGen !== gen) return;

        const state = get();
        const newAll = new Map(state.allPOIs);
        for (const m of merchants) {
          const poiId = `merchant-${m.id}`;
          const cat = `eco_merchant.${(m.category || 'general').toLowerCase().replace(/\s+/g, '_')}`;
          newAll.set(poiId, {
            id: poiId,
            name: m.name,
            category: 'eco_merchant',
            subcategory: cat,
            coordinate: { lat: Number(m.lat), lng: Number(m.lng) },
            address: m.address ?? undefined,
            rating: m.rating != null ? Number(m.rating) : undefined,
            reviewCount: m.review_count ?? undefined,
            types: ['eco_merchant', cat],
            description: m.description ?? undefined,
            // Extended merchant metadata on the POI object
            _isMerchant: true,
            _merchantId: m.id,
            _sponsorTier: m.sponsor_tier || 'free',
            _priorityBoost: m.priority_boost || 0,
          } as POI & { _isMerchant: boolean; _merchantId: string; _sponsorTier: string; _priorityBoost: number });
        }
        set({ allPOIs: newAll, serial: state.serial + 1 });
        diagLog('merchants-injected', { count: merchants.length });
      });
    }
  },

  setFilter(filter) {
    const prev = get().activeFilter;
    if (filter === prev) return;

    const state = get();
    const cache = new Map(state._filterCache);
    const prevKey = prev ?? '__all__';

    // Save current filter's data to cache (if there's anything to save)
    if (state.allPOIs.size > 0) {
      cache.set(prevKey, {
        allPOIs: state.allPOIs,
        fetchedTiles: state.fetchedTiles,
      });
    }

    // Check if we have cached data for the new filter
    const newKey = filter ?? '__all__';
    const cached = cache.get(newKey);

    if (cached) {
      // Instant restore from cache — zero API calls
      set({
        activeFilter: filter,
        allPOIs: cached.allPOIs,
        fetchedTiles: cached.fetchedTiles,
        inflightTiles: new Set(),
        serial: state.serial + 1,
        _fetchGen: state._fetchGen + 1,
        _filterCache: cache,
      });
    } else {
      // No cache — clear and start fresh
      set({
        activeFilter: filter,
        allPOIs: new Map(),
        fetchedTiles: new Set(),
        inflightTiles: new Set(),
        serial: state.serial + 1,
        _fetchGen: state._fetchGen + 1,
        _filterCache: cache,
      });
    }
  },

  getPOIArray() {
    return Array.from(get().allPOIs.values());
  },
}));
