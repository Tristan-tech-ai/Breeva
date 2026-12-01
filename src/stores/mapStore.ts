import { coarsePoint } from '../lib/coarsePoint';
import { create } from 'zustand';
import type { Coordinate, Route, AirQualityData, TransportMode } from '../types';
import {
  getDirections,
  searchPlaces,
  reverseGeocode,
  getAirQuality,
  TRANSPORT_MODES,
  getAreaEnvironmentData,
  analyzeRouteEnvironment,
  pickEcoWaypoint,
  getPerpendicularWaypoint,
  routeGeometrySimilar,
  getVayuRouteScore,
  getVayuVehicleType,
  getCleanRoute,
  fetchRouteReasoning,
} from '../lib/api';
import { searchGoogleMaps } from '../lib/searchapi';
import { relabelScoredRoutes } from '../lib/routeLabels';
import { readFieldArea } from '../lib/field/areaClient';
import { readLatarArea } from '../lib/nasional/bacaanLatar';
import { FIELD_REGIONS, startRegionHere } from '../lib/field/source';
import { cariDiWilayahLain } from '../lib/cariWilayahLain';
import { parseViewLink } from '../lib/route/share';
import { basemapRegion } from '../lib/basemapVector';
import { fieldBase } from '../lib/field/source';
import { denganTambahan, loadPoiPack, poiCategoryLabel, searchPoiPack } from '../lib/poiPack';
import { namaTujuan, TUJUAN_TANPA_NAMA } from '../lib/route/perjalanan';
import { daftarPenjaga } from '../lib/penjaga-muat';

const FIELD_STATIC_STORE = import.meta.env.VITE_FIELD_STATIC === 'true';
/** M-F05: number of the latest place search; an answer to an older one is dropped. */
let cariSeq = 0;
// M-F82: readings asked for by a GPS fix; the map-centre reading of Beranda (no fix yet, or location refused) never
// overwrites one of them, whichever answers first.
let bacaanGps = 0;
/** M-F05: a field region's place pack is also searched within this many degrees (about 55 km) of it. */
export const PAKET_DEKAT_DERAJAT = 0.5;
// ?pusat=lat,lng,zoom: the app map opens at that view (QA screenshots of one street, demo links)
const START_VIEW = (() => { try { return parseViewLink(globalThis.location?.search ?? ''); } catch { return null; } })();

export interface SearchResult {
  name: string;
  coordinate: Coordinate;
  address?: string;
  category?: string;
  placeId?: string;
  dataId?: string;
  distance?: number;
  rating?: number;
  reviewCount?: number;
  thumbnail?: string;
  openState?: string;
  types?: string[];
  price?: string;
  description?: string;
  hours?: string;
}

type BottomSheetState = 'peek' | 'half' | 'full' | 'hidden';

interface MapState {
  // Map state
  center: Coordinate;
  zoom: number;
  userLocation: Coordinate | null;
  isLocating: boolean;
  locationError: string | null;
  watchId: number | null;

  // Search state
  searchQuery: string;
  searchResults: SearchResult[];
  isSearching: boolean;
  recentSearches: SearchResult[];

  // View target (fly-to on search select)
  /** where the map flies to; `zoom` set by a kab/kota answer of the search box (N-49), else at least 16 */
  viewTarget: (Coordinate & { zoom?: number }) | null;

  // Destination
  destination: Coordinate | null;
  destinationName: string | null;

  // Routes
  routes: Route[];
  selectedRoute: Route | null;
  isCalculatingRoutes: boolean;
  transportMode: TransportMode;
  // Tier 2 M1 — 0=fastest, 1=cleanest. Default balanced.
  routeAqiWeight: number;

  // Air Quality
  currentAQI: AirQualityData | null;
  routeAQIs: Map<string, AirQualityData>;

  // Bottom Sheet
  bottomSheetState: BottomSheetState;

  // Navigation camera (chase-cam during an active walk)
  navCameraMode: 'north' | 'heading';
  isFollowing: boolean;
  recenterNonce: number;

  // Actions
  setCenter: (center: Coordinate) => void;
  setZoom: (zoom: number) => void;
  setViewTarget: (coord: (Coordinate & { zoom?: number }) | null) => void;
  setUserLocation: (location: Coordinate | null) => void;
  /** force: the user asked for their position (a locate button), so the map goes there even after they moved it */
  startLocating: (force?: boolean) => void;
  /** M-U16: the user has touched the map; a first GPS fix arriving later must not pull the view away from where they look */
  userMovedMap: boolean;
  noteUserMovedMap: () => void;
  stopLocating: () => void;
  setSearchQuery: (query: string) => void;
  search: (query: string) => Promise<void>;
  /** N-47: start preparing the region's place pack (sliced) when the search box gets focus, before the first letter */
  siapkanCari: () => void;
  clearSearch: () => void;
  setDestination: (coord: Coordinate, name?: string) => Promise<void>;
  clearDestination: () => void;
  calculateRoutes: () => Promise<void>;
  selectRoute: (route: Route) => void;
  clearRoutes: () => void;
  setTransportMode: (mode: TransportMode) => void;
  setRouteAqiWeight: (weight: number) => void;
  fetchAirQuality: (coord: Coordinate) => Promise<void>;
  /** Reading for the map centre: static field when the area has one, otherwise the API (fetchAirQuality). */
  fetchAreaReading: (coord: Coordinate) => Promise<void>;
  /** Field reading for the map centre while there is no GPS reading yet (Beranda without location permission). */
  fetchCenterReading: (coord: Coordinate) => Promise<void>;
  setBottomSheetState: (state: BottomSheetState) => void;
  addRecentSearch: (result: SearchResult) => void;
  setNavCameraMode: (mode: 'north' | 'heading') => void;
  toggleNavCameraMode: () => void;
  setFollowing: (v: boolean) => void;
  recenter: () => void;
}

/** What a first GPS fix does to the store (M-U16): the position always, the map centre only when the view is still the
 * app's own (the user has not moved the map) or the user asked for their position. Pure, tested. */
export function firstFixView(location: Coordinate, centre: Coordinate, userMoved: boolean, force: boolean): { userLocation: Coordinate; center: Coordinate; isLocating: false } {
  return { userLocation: location, center: force || !userMoved ? location : centre, isLocating: false };
}

// Load recent searches from localStorage
const loadRecentSearches = (): SearchResult[] => {
  try {
    const stored = localStorage.getItem('breeva_recent_searches');
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
};

export const useMapStore = create<MapState>()((set, get) => ({
  // Initial centre: with the static field, a region whose roads have colour (F1-52); without it, Jakarta as before.
  center: START_VIEW ? { lat: START_VIEW.lat, lng: START_VIEW.lng } : FIELD_STATIC_STORE ? startRegionHere().home : { lat: -6.2088, lng: 106.8456 },
  zoom: 15,
  userLocation: null,
  isLocating: false,
  locationError: null,
  watchId: null,

  searchQuery: '',
  searchResults: [],
  isSearching: false,
  recentSearches: loadRecentSearches(),

  viewTarget: null,
  destination: null,
  destinationName: null,

  routes: [],
  selectedRoute: null,
  isCalculatingRoutes: false,
  transportMode: 'walking' as TransportMode,
  routeAqiWeight: 0.5,

  currentAQI: null,
  routeAQIs: new Map(),

  bottomSheetState: 'peek',

  // Default north-up (always-smooth, no map rotation). Users opt into heading-up
  // (rotates the map to travel direction) via the compass toggle; the choice persists.
  navCameraMode: ((): 'north' | 'heading' => {
    try {
      const v = localStorage.getItem('breeva_nav_cam');
      return v === 'north' || v === 'heading' ? v : 'north';
    } catch {
      return 'north';
    }
  })(),
  isFollowing: true,
  recenterNonce: 0,

  // Actions
  setCenter: (center) => set({ center }),
  setZoom: (zoom) => set({ zoom }),
  setUserLocation: (location) => {
    set({ userLocation: location });
    // Do NOT auto-set center here — that causes constant camera jitter
  },

  setNavCameraMode: (mode) => {
    try { localStorage.setItem('breeva_nav_cam', mode); } catch { /* ignore */ }
    set({ navCameraMode: mode });
  },
  toggleNavCameraMode: () => {
    const next = get().navCameraMode === 'north' ? 'heading' : 'north';
    try { localStorage.setItem('breeva_nav_cam', next); } catch { /* ignore */ }
    set({ navCameraMode: next });
  },
  setFollowing: (v) => set({ isFollowing: v }),
  recenter: () => set((s) => ({ isFollowing: true, recenterNonce: s.recenterNonce + 1 })),

  userMovedMap: false,
  noteUserMovedMap: () => { if (!get().userMovedMap) set({ userMovedMap: true }); },

  startLocating: (force = false) => {
    if (!navigator.geolocation) {
      set({ locationError: 'Geolocation is not supported by your browser' });
      return;
    }

    set({ isLocating: true, locationError: null });
    // M-F82: until a fix arrives (or when location is refused) Beranda shows the reading of the map centre, as /peta does
    if (!get().currentAQI) void get().fetchCenterReading(get().center);

    // Get initial position — use maximumAge: 0 for a fresh fix
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const location = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        // M-U16: the first fix centres the map only while the user has not touched it (it used to arrive seconds after
        // they had zoomed out or panned elsewhere and fly the view back), or when they asked for it
        set(firstFixView(location, get().center, get().userMovedMap, force));

        // Reading for the user's area: the static field inside a field region (the number /peta and /pantau show), the
        // API elsewhere with only a rounded point (about 1 km) leaving the device (F3-14). M-F25: the API alone gave
        // ISPU 194 at FT Unpak while the field cell held 35 µg/m³.
        bacaanGps++;
        void get().fetchAreaReading(coarsePoint(location));
      },
      (error) => {
        set({ locationError: error.message, isLocating: false });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );

    // Watch position for live updates — short cache for smoother UX
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        set({
          userLocation: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          },
        });
      },
      (error) => {
        console.warn('Position watch error:', error.message);
      },
      { enableHighAccuracy: true, maximumAge: 3000 }
    );

    set({ watchId });
  },

  stopLocating: () => {
    const { watchId } = get();
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      set({ watchId: null });
    }
  },

  setSearchQuery: (query) => set({ searchQuery: query }),

  siapkanCari: () => {
    const anchor = get().userLocation || get().center;
    const region = FIELD_STATIC_STORE ? basemapRegion(anchor.lat, anchor.lng) : null;
    if (region) void loadPoiPack(fieldBase(), region).catch(() => {});
  },

  search: async (query) => {
    if (!query.trim()) {
      set({ searchResults: [] });
      return;
    }

    // M-F05 (uji Chrome 30 Nov): every search is numbered and an answer for older text is dropped, and the results of the
    // previous text are cleared at once, so "Pan" results are never shown (or tapped) while the box says "Pantai Kuta"
    const seq = ++cariSeq;
    const basi = () => seq !== cariSeq;
    const setHasil = (s: Partial<MapState>) => { if (!basi()) set(s); };
    set({ isSearching: true, searchResults: [] });
    const { userLocation } = get();

    // F1-71: inside a field region the region's own places answer first, also without internet; M-F05: also near one
    // (Tabanan, Gianyar, Kabupaten Bogor: their trips go to the region), searched first, the web search still follows
    const anchor = userLocation || get().center;
    const region = FIELD_STATIC_STORE ? basemapRegion(anchor.lat, anchor.lng) : null;
    const regionPaket = FIELD_STATIC_STORE ? region ?? basemapRegion(anchor.lat, anchor.lng, PAKET_DEKAT_DERAJAT) : null;
    let local: SearchResult[] = [];
    if (regionPaket) {
      try {
        local = searchPoiPack(await denganTambahan(await loadPoiPack(fieldBase(), regionPaket), regionPaket), query, anchor).map((p) => ({
          name: p.name, coordinate: p.coordinate, address: p.address, category: poiCategoryLabel(p.types?.[0]), types: p.types,
        }));
        if (local.length) setHasil({ searchResults: local });
      } catch { /* no pack: the web search below still answers */ }
    }
    if (basi()) return;
    // M-F105: fewer than three answers here also searches the other pilot regions' places (from Bali "Stasiun Bogor"
    // found nothing: the region's pack has no Bogor places and the ORS geocoder is gone since 30 Nov)
    if (FIELD_STATIC_STORE && local.length < 3) {
      const lain = await cariDiWilayahLain(query, anchor, regionPaket, FIELD_REGIONS.map((r) => r.name),
        async (w) => denganTambahan(await loadPoiPack(fieldBase(), w), w));
      if (basi()) return;
      if (lain.length) {
        local = [...local, ...lain.map((p) => ({ name: p.name, coordinate: p.coordinate, address: p.address, category: poiCategoryLabel(p.types?.[0]), types: p.types }))];
        setHasil({ searchResults: local });
      }
    }
    const withLocal = (remote: SearchResult[]): SearchResult[] => {
      const near = (a: SearchResult, b: SearchResult) => Math.abs(a.coordinate.lat - b.coordinate.lat) < 0.0005 && Math.abs(a.coordinate.lng - b.coordinate.lng) < 0.0005;
      return [...local, ...remote.filter((r) => !local.some((l) => near(l, r)))];
    };

    // Inside a field region the places come from the region's open pack; addresses from the ORS geocoder. No Google
    // results there: Google content may not be stored or shown on a non-Google map, and SearchAPI returned shops far away
    // (Jakarta, Bandung) for a Bogor search (Tristan, 18 Nov 2026).
    if (region) {
      if (local.length >= 3) { setHasil({ searchResults: local, isSearching: false }); return; }
      try {
        const { places } = await searchPlaces(query, anchor);
        setHasil({ searchResults: withLocal(places), isSearching: false });
      } catch {
        setHasil({ searchResults: local, isSearching: false });
      }
      return;
    }

    // Outside the field regions: Google Maps via SearchAPI first (richest data)
    let googleResults: SearchResult[] = [];
    try {
      const gResults = await searchGoogleMaps(query, userLocation || undefined);
      googleResults = gResults
        .filter((r) => r.gps_coordinates)
        .map((r) => ({
          name: r.title,
          coordinate: { lat: r.gps_coordinates!.latitude, lng: r.gps_coordinates!.longitude },
          address: r.address,
          category: r.type || r.types?.[0],
          placeId: r.place_id,
          dataId: r.data_id,
          rating: r.rating,
          reviewCount: r.reviews,
          thumbnail: r.thumbnail,
          openState: r.open_state || r.hours,
          types: r.types,
          price: r.price,
          description: r.description,
          hours: r.hours,
        }));
    } catch { /* ignore */ }
    if (basi()) return;

    // If Google returned enough results, use them directly
    if (googleResults.length >= 3) {
      setHasil({ searchResults: withLocal(googleResults), isSearching: false });
      return;
    }

    // Otherwise, also try ORS geocoding and merge for sparse areas
    try {
      const { places } = await searchPlaces(query, userLocation || undefined);
      const seen = new Set(googleResults.map(r => `${r.coordinate.lat.toFixed(4)},${r.coordinate.lng.toFixed(4)}`));
      const merged = [...googleResults];
      for (const p of places) {
        const key = `${p.coordinate.lat.toFixed(4)},${p.coordinate.lng.toFixed(4)}`;
        if (!seen.has(key)) { merged.push(p); seen.add(key); }
      }
      setHasil({ searchResults: withLocal(merged), isSearching: false });
    } catch {
      setHasil({ searchResults: withLocal(googleResults), isSearching: false });
    }
  },

  clearSearch: () => set({ searchQuery: '', searchResults: [] }),

  setViewTarget: (coord) => set({ viewTarget: coord }),

  setDestination: async (coord, name) => {
    // A walk keeps its destination (Tristan, 27 Nov): a tap on the map moved the pin and the "Menuju" name while the
    // line and the arrival check still followed the old route. End the walk first to choose another place.
    const { useWalkStore } = await import('./walkStore');
    if (useWalkStore.getState().isTracking) {
      const { default: toast } = await import('react-hot-toast');
      toast('Sedang berjalan: akhiri perjalanan dulu untuk memilih tujuan lain.', { id: 'tujuan-terkunci' });
      return;
    }
    if (!name) {
      // the region's place pack names the spot ("Dekat ..."); the old reverse geocoder (ORS) answers 410 since it moved
      const region = FIELD_STATIC_STORE ? basemapRegion(coord.lat, coord.lng) : null;
      if (region) {
        try { name = namaTujuan(await loadPoiPack(fieldBase(), region), coord) ?? undefined; } catch { /* no pack: below */ }
      }
      if (!name && !FIELD_STATIC_STORE) {
        const { address } = await reverseGeocode(coord);
        name = address ?? undefined;
      }
      name = name || TUJUAN_TANPA_NAMA;
    }
    set({
      destination: coord,
      destinationName: name,
      bottomSheetState: 'half',
    });

    // Also add to recent searches
    get().addRecentSearch({ name: name!, coordinate: coord });
  },

  clearDestination: () =>
    set({
      destination: null,
      destinationName: null,
      routes: [],
      selectedRoute: null,
      bottomSheetState: 'peek',
    }),

  calculateRoutes: async () => {
    const { userLocation, destination, transportMode } = get();
    if (!userLocation || !destination) return;

    set({ isCalculatingRoutes: true, routes: [], selectedRoute: null });

    const modeInfo = TRANSPORT_MODES.find((m) => m.id === transportMode) || TRANSPORT_MODES[0];

    // ── Try VAYU clean-route first (server-side, VAYU-scored) ──
    try {
      const cleanResult = await getCleanRoute(
        [userLocation.lat, userLocation.lng],
        [destination.lat, destination.lng],
        modeInfo.orsProfile,
        3,
        {
          aqi_weight: get().routeAqiWeight,
          start_at: new Date().toISOString(),
          // 2026-05-24 Valhalla pivot: send native costing alongside legacy profile.
          // Backend feature-flag (ROUTING_ENGINE env) decides which to use.
          valhalla_costing: modeInfo.valhallaCosting,
          valhalla_options: modeInfo.valhallaOptions,
        }
      );

      if (cleanResult && cleanResult.routes.length > 0) {
        const finalRoutes: Route[] = cleanResult.routes.map((cr) => ({
          id: crypto.randomUUID(),
          user_id: '',
          start_point: userLocation,
          end_point: destination,
          waypoints: cr.polyline,
          instructions: cr.instructions,
          distance_meters: cr.distance_meters,
          duration_seconds: cr.duration_seconds,
          avg_aqi: cr.vayu_avg_aqi,
          eco_points_earned: Math.round(
            (cr.distance_meters / 1000) * modeInfo.ecoPointsMultiplier * 10
          ),
          route_type: cr.route_label === 'cleanest' ? 'eco'
                    : cr.route_label === 'fastest' ? 'fast'
                    : 'balanced',
          created_at: new Date().toISOString(),
          traffic_level: cr.traffic_level as Route['traffic_level'],
          green_score: cr.green_score,
          // No confidence number until a validated interval exists (F5); only whether the model scored it.
          aqi_estimate: cr.vayu_scored ? 'model' : 'rough',
          road_summary: `VAYU-scored (${cr.vayu_segment_count} segments)`,
          aqi_factors: [`Avg AQI: ${cr.vayu_avg_aqi}`, `Max AQI: ${cr.vayu_max_aqi}`],
          vayu_score: {
            avg_aqi: cr.vayu_avg_aqi,
            max_aqi: cr.vayu_max_aqi,
            min_aqi: cr.vayu_min_aqi ?? cr.vayu_avg_aqi,
            segment_count: cr.vayu_segment_count,
            segments: cr.segments,
            ai_enhanced: cr.vayu_scored,
            vayu_scored: cr.vayu_scored,
          },
          vayu_avg_aqi: cr.vayu_avg_aqi,
          vayu_min_aqi: cr.vayu_min_aqi,
          vayu_pollution_index: cr.vayu_pollution_index,
          vayu_segment_count: cr.vayu_segment_count,
          vayu_haber_dose: cr.vayu_haber_dose,
          vayu_trap_exposure: cr.vayu_trap_exposure,
          vayu_trap_reduction_pct: cr.vayu_trap_reduction_pct,
          vayu_trap_conc_reduction_pct: cr.vayu_trap_conc_reduction_pct,
          gemini_reasoning: cr.gemini_reasoning ?? undefined,
          route_label: cr.route_label,
          forecast_summary: cr.forecast_summary ?? null,
        }));

        set({
          routes: finalRoutes,
          selectedRoute: finalRoutes.find((r) => r.route_type === 'eco') || finalRoutes[0] || null,
          isCalculatingRoutes: false,
          bottomSheetState: 'half',
        });

        // Async: fetch the Gemini "why this route" copy without blocking the route response.
        // Patch it onto the routes once it arrives (no-op if Gemini returns nothing).
        const reasoningKey = (cleanResult.meta as { reasoning_key?: string } | undefined)?.reasoning_key;
        if (reasoningKey) {
          void fetchRouteReasoning(reasoningKey).then((reasoning) => {
            if (!reasoning) return;
            set((s) => ({
              routes: s.routes.map((r) => ({ ...r, gemini_reasoning: r.gemini_reasoning ?? reasoning })),
              selectedRoute: s.selectedRoute
                ? { ...s.selectedRoute, gemini_reasoning: s.selectedRoute.gemini_reasoning ?? reasoning }
                : s.selectedRoute,
            }));
          });
        }
        return; // Clean-route succeeded — skip legacy flow
      }
    } catch (e) {
      console.warn('Clean-route unavailable, falling back to legacy:', e);
    }

    // ── Legacy fallback: existing Overpass + Gemini + ORS flow ──
    try {
      const midpoint: Coordinate = {
        lat: (userLocation.lat + destination.lat) / 2,
        lng: (userLocation.lng + destination.lng) / 2,
      };

      // ── Step 1: Parallel fetch — Overpass env data + AQI ──
      const [envData, aqiResult] = await Promise.all([
        getAreaEnvironmentData(userLocation, destination),
        getAirQuality(midpoint),
      ]);

      const baseAQI = aqiResult.data?.aqi ?? 50;
      const { greenSpaces, roads, pollutionSources, waterBodies } = envData;

      // ── Step 2: Heuristic waypoint strategies (the client no longer calls an LLM) ──
      type RouteStrategy = {
        label: 'fast' | 'balanced' | 'eco';
        waypoints?: Coordinate[];
      };

      const strategies: RouteStrategy[] = [];

      // Strategy 1: Direct (fastest)
      strategies.push({ label: 'fast' });

      // Strategy 2: Through a park/green space
      const ecoWp = greenSpaces.length > 0
        ? pickEcoWaypoint(userLocation, destination, greenSpaces)
        : null;
      if (ecoWp) {
        strategies.push({ label: 'eco', waypoints: [ecoWp] });
      } else {
        // Force different path via perpendicular offset
        const perpWp = getPerpendicularWaypoint(userLocation, destination, 300);
        strategies.push({ label: 'eco', waypoints: [perpWp] });
      }

      // Strategy 3: Opposite perpendicular direction
      const balancedWp = getPerpendicularWaypoint(userLocation, destination, -250);
      strategies.push({ label: 'balanced', waypoints: [balancedWp] });

      // ── Step 4: Fetch all 3 routes from ORS in parallel ──
      const routeResults = await Promise.all(
        strategies.map(async (strat) => {
          try {
            const result = await getDirections(
              userLocation, destination, modeInfo.orsProfile, strat.waypoints
            );
            return { label: strat.label, route: result.routes[0] || null };
          } catch {
            return { label: strat.label, route: null };
          }
        })
      );

      // Collect successful routes
      let collected = routeResults.filter(
        (r): r is { label: 'fast' | 'balanced' | 'eco'; route: Route } => r.route !== null
      );

      // Dedup: remove routes that are geometrically identical
      const deduped: typeof collected = [];
      for (const r of collected) {
        if (!routeGeometrySimilar(r.route, deduped.map((d) => d.route), 50)) {
          deduped.push(r);
        }
      }
      collected = deduped;

      // ── Step 4b: If < 3 unique routes, supplement with ORS alternatives ──
      if (collected.length < 3) {
        try {
          const altResult = await getDirections(
            userLocation, destination, modeInfo.orsProfile, undefined,
            { alternative_routes: { share_factor: 0.3, target_count: 3, weight_factor: 2.0 } }
          );
          const missingLabels: Array<'fast' | 'balanced' | 'eco'> = (
            ['fast', 'balanced', 'eco'] as const
          ).filter((l) => !collected.some((c) => c.label === l));

          for (const alt of altResult.routes) {
            if (collected.length >= 3 || missingLabels.length === 0) break;
            if (!routeGeometrySimilar(alt, collected.map((c) => c.route), 50)) {
              collected.push({ label: missingLabels.shift()!, route: alt });
            }
          }
        } catch { /* ignore */ }
      }

      // ── Step 4c: Last resort — perpendicular fallbacks ──
      if (collected.length < 3) {
        const offsets = [350, -350, 500, -500];
        const missingLabels: Array<'fast' | 'balanced' | 'eco'> = (
          ['fast', 'balanced', 'eco'] as const
        ).filter((l) => !collected.some((c) => c.label === l));

        for (const offset of offsets) {
          if (collected.length >= 3 || missingLabels.length === 0) break;
          const wp = getPerpendicularWaypoint(userLocation, destination, offset);
          try {
            const result = await getDirections(
              userLocation, destination, modeInfo.orsProfile, [wp]
            );
            const route = result.routes[0];
            if (route && !routeGeometrySimilar(route, collected.map((c) => c.route), 50)) {
              collected.push({ label: missingLabels.shift()!, route });
            }
          } catch { /* ignore */ }
        }
      }

      if (collected.length === 0) {
        // Absolute fallback: single direct route
        const fallback = await getDirections(userLocation, destination, modeInfo.orsProfile);
        if (fallback.routes[0]) {
          collected.push({ label: 'balanced', route: fallback.routes[0] });
        }
      }

      if (collected.length === 0) {
        set({ isCalculatingRoutes: false });
        return;
      }

      // ── Step 5: Analyze each route's environment ──
      const analyzed = collected.map(({ label, route }) => {
        const env = analyzeRouteEnvironment(
          route.waypoints, roads, greenSpaces, pollutionSources, waterBodies, baseAQI
        );
        return { label, route, env };
      });

      // ── Step 5b: Re-classify labels based on actual scores ──
      // Gemini's waypoints may not perfectly match (e.g. "cleanest" waypoints
      // might route through a busy road). Re-check and reassign labels.
      if (analyzed.length >= 3) {
        const byDuration = [...analyzed].sort((a, b) => a.route.duration_seconds - b.route.duration_seconds);
        const byAQI = [...analyzed].sort((a, b) => a.env.estimatedAQI - b.env.estimatedAQI);

        // Reset labels
        for (const a of analyzed) a.label = 'balanced';

        // Fastest = shortest duration
        byDuration[0].label = 'fast';
        // Cleanest = best AQI (that isn't already fast)
        const cleanest = byAQI.find((a) => a.label !== 'fast');
        if (cleanest) cleanest.label = 'eco';
        // Rest stays balanced
      } else if (analyzed.length === 2) {
        const [a, b] = analyzed;
        if (a.route.duration_seconds <= b.route.duration_seconds) {
          a.label = 'fast';
          b.label = 'eco';
        } else {
          b.label = 'fast';
          a.label = 'eco';
        }
      } else {
        analyzed[0].label = 'balanced';
      }

      // ── Step 7: Build final routes with VAYU route-score ──
      const labelOrder: Record<string, number> = { fast: 0, balanced: 1, eco: 2 };
      analyzed.sort((a, b) => (labelOrder[a.label] ?? 1) - (labelOrder[b.label] ?? 1));

      const vayuVehicle = getVayuVehicleType(transportMode);

      const finalRoutes: Route[] = await Promise.all(
        analyzed.map(async (r) => {
          // Without a VAYU score the value is a heuristic from map features: shown as a rough estimate, no confidence number.
          let aqiForRoute = r.env.estimatedAQI;
          let estimate: 'model' | 'rough' = 'rough';

          // Try VAYU route-score for more accurate AQI
          const polyline: [number, number][] = r.route.waypoints.map(wp => [wp.lat, wp.lng]);
          if (polyline.length >= 2) {
            const vayuScore = await getVayuRouteScore(
              polyline, vayuVehicle, r.route.duration_seconds
            );
            if (vayuScore) {
              aqiForRoute = vayuScore.avg_aqi;
              estimate = 'model';
            }
          }

          return {
            ...r.route,
            id: crypto.randomUUID(),
            route_type: r.label,
            avg_aqi: aqiForRoute,
            eco_points_earned: Math.round(
              (r.route.distance_meters / 1000) * modeInfo.ecoPointsMultiplier * 10
            ),
            traffic_level: r.env.trafficLevel,
            green_score: r.env.greenScore,
            aqi_estimate: estimate,
            road_summary: r.env.summary,
            aqi_factors: r.env.aqiFactors,
          };
        })
      );

      // "Cleanest" only when every route was scored by the model; otherwise the labels came from a heuristic.
      const labelled = relabelScoredRoutes(finalRoutes);

      set({
        routes: labelled,
        selectedRoute: labelled.find((r) => r.route_type === 'eco') || labelled[0] || null,
        isCalculatingRoutes: false,
        bottomSheetState: 'half',
      });
    } catch (error) {
      console.error('Error calculating routes:', error);
      set({ isCalculatingRoutes: false });
    }
  },

  selectRoute: (route) => set({ selectedRoute: route }),
  clearRoutes: () => set({ routes: [], selectedRoute: null }),
  setTransportMode: (mode) => {
    set({ transportMode: mode, routes: [], selectedRoute: null });
    // If destination exists, recalculate immediately
    const { destination } = get();
    if (destination) {
      get().calculateRoutes();
    }
  },

  setRouteAqiWeight: (weight) => {
    const w = Math.max(0, Math.min(1, weight));
    set({ routeAqiWeight: w });
    // Recompute routes with the new weight if destination is set.
    const { destination, isCalculatingRoutes } = get();
    if (destination && !isCalculatingRoutes) {
      get().calculateRoutes();
    }
  },

  fetchAirQuality: async (coord) => {
    const { data } = await getAirQuality(coord);
    if (data) {
      set({ currentAQI: data });
    }
  },

  fetchCenterReading: async (coord) => {
    const sebelum = bacaanGps;
    const p = coarsePoint(coord);
    // field, else the national kab/kota background (a static file, nothing about the user leaves the device); the old
    // API only answers for the GPS point, not for a guessed centre
    const bacaan = (await readFieldArea(p)) ?? (FIELD_STATIC_STORE ? await readLatarArea(p, fieldBase()) : null);
    if (bacaan && bacaanGps === sebelum && !get().currentAQI) set({ currentAQI: bacaan });
  },

  fetchAreaReading: async (coord) => {
    const fromField = await readFieldArea(coord);
    if (fromField) {
      set({ currentAQI: fromField });
      return;
    }
    // M-D06: outside the field regions the same kab/kota background /pantau and /udara show; the old API only when the
    // background has no value there (outside Indonesia, file missing)
    const fromLatar = FIELD_STATIC_STORE ? await readLatarArea(coord, fieldBase()) : null;
    if (fromLatar) {
      set({ currentAQI: fromLatar });
      return;
    }
    await get().fetchAirQuality(coord);
  },

  setBottomSheetState: (state) => set({ bottomSheetState: state }),

  addRecentSearch: (result) => {
    const { recentSearches } = get();
    // Deduplicate and limit to 5
    const filtered = recentSearches.filter(
      (s) =>
        s.coordinate.lat !== result.coordinate.lat ||
        s.coordinate.lng !== result.coordinate.lng
    );
    const updated = [result, ...filtered].slice(0, 5);
    set({ recentSearches: updated });
    try {
      localStorage.setItem('breeva_recent_searches', JSON.stringify(updated));
    } catch {
      // ignore
    }
  },
}));

// A new build must not reload the page while routes are being computed (pwa.ts, M-U00).
daftarPenjaga(() => useMapStore.getState().isCalculatingRoutes);
