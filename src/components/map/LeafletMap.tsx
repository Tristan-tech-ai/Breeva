import { useEffect, useRef, useState } from 'react';
import { MapContainer, useMap, useMapEvents } from 'react-leaflet';
import BasemapLayer from './VectorBasemap';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-rotate';
import { LocateFixed, Compass, Navigation } from 'lucide-react';
import { useMapStore } from '../../stores/mapStore';
import { useWalkStore } from '../../stores/walkStore';
import { useDeviceHeading } from '../../hooks/useDeviceHeading';
import { lookAheadPoint, routeProgress, splitPathAtFraction } from '../../lib/geo';
import { useRoadPollutionLayer } from './RoadPollutionLayer';
import { useRoadMvtLayer } from './RoadMvtLayer';
import { useFieldLayer } from './FieldLayer';
import { useNationalExhaust } from './NationalExhaustLayer';
import { useWalkRouting, type WalkRoutingState } from './WalkRouteLayer';

// Static field (PMTiles + value cells) instead of /api road tiles; see src/lib/field/source.ts.
const FIELD_STATIC = import.meta.env.VITE_FIELD_STATIC === 'true';
import type { RoadLayerMeta } from './RoadPollutionLayer';
import { useAQIStationLayer } from './AQIStationLayer';
import POILayer from './POILayer';
import { GCNConfidenceLegend } from './GCNConfidenceLegend';
import type { POI } from '../../lib/poi-api';
import type { Coordinate } from '../../types';
import type { PollutantType, RoadDisplayMode } from '../../types';
import { getAQIColor, getRouteColor } from './mapColors';
import { basemap } from '../../lib/basemap';
import { useMapAttribution } from './useMapAttribution';
import { ROAD_ATTRIBUTION, WAQI_ATTRIBUTION } from '../../lib/attribution';
import type { RouteLink } from '../../lib/route/share';
import type { RouteDest } from './WalkRouteLayer';
import WheelGuard from './WheelGuard';
import { FIELD_REGIONS } from '../../lib/field/source';
import { onFirstDraw, petaDasarMenunggu } from '../../lib/field/firstDraw';
import { PETA_HEMAT, PETA_MIN_ZOOM } from '../../lib/mapPerf';
import KartuRuas from './KartuRuas';
import { useTitikApiPeta, useTitikSensorPeta } from './LapisanAplikasi';
import { useAnginPeta } from './LapisanAngin';
import { lipatAtribusi } from '../../lib/map/lipatAtribusi';
import { kartuTerbuka, tutupKartu } from '../../lib/field/kartu';
import { useNavigate } from 'react-router-dom';
import { tautanDalam } from '../../lib/kembali';

const toTuple = (wp: Coordinate): L.LatLngTuple => [wp.lat, wp.lng];

// ── Navigation camera helpers ────────────────────────────────────────

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// leaflet-rotate adds setBearing/getBearing; both are feature-detected so the
// map degrades to a stable north-up follow-cam if the plugin ever fails to load.
function getMapBearing(map: L.Map): number {
  try {
    const m = map as unknown as { getBearing?: () => number; options?: { rotate?: boolean } };
    return m.options?.rotate && typeof m.getBearing === 'function' ? (m.getBearing() || 0) : 0;
  } catch {
    return 0;
  }
}
function setMapBearing(map: L.Map, deg: number): void {
  try {
    const m = map as unknown as { setBearing?: (d: number) => void; getBearing?: () => number; options?: { rotate?: boolean } };
    if (!m.options?.rotate || typeof m.setBearing !== 'function') return;
    // Skip redundant rotations (each one re-lays the rotate pane).
    const cur = typeof m.getBearing === 'function' ? (m.getBearing() || 0) : 0;
    if (Math.abs(((deg - cur + 540) % 360) - 180) < 1) return;
    m.setBearing(deg);
  } catch {
    /* ignore */
  }
}

// Navigation camera tuning. ZOOM IS FIXED during a walk — any speed-driven zoom
// thrashes because noisy GPS speed keeps crossing thresholds. The camera instead
// glides via a per-frame eased follow (rAF), so it's smooth and never pumps in/out.
const NAV_ZOOM = 17;          // stable walking zoom (user can still pinch)
const LOOK_AHEAD_M = 28;      // bias the view slightly down the road ahead
const CENTER_EASE = 0.14;     // per-frame lerp toward the target (lower = smoother/slower)
const BEARING_EASE = 0.16;    // per-frame ease for heading-up rotation


// ── Custom marker icons ──────────────────────────────────────────────

// Directional puck: emerald heading chevron (rotated to travel bearing) over a
// solid dot with a soft accuracy halo. The chevron lives in `.puck-rotor` so we
// can spin it without touching Leaflet's own positioning transform on the root.
function createUserIcon(): L.DivIcon {
  return L.divIcon({
    className: 'user-location-marker',
    html: `
      <div style="position:relative;width:30px;height:30px;">
        <div style="position:absolute;inset:-9px;border-radius:9999px;background:rgba(16,185,129,0.16);"></div>
        <div style="position:absolute;inset:-9px;border-radius:9999px;background:rgba(16,185,129,0.22);" class="animate-ping"></div>
        <div class="puck-rotor" style="position:absolute;inset:0;transition:transform .25s ease-out;opacity:0;">
          <svg width="30" height="30" viewBox="0 0 30 30" style="position:absolute;inset:0;">
            <path d="M15 1.5 L22 14 L15 10.5 L8 14 Z" fill="#10b981" stroke="white" stroke-width="1.4" stroke-linejoin="round"/>
          </svg>
        </div>
        <div style="position:absolute;left:50%;top:50%;width:15px;height:15px;margin:-7.5px 0 0 -7.5px;border-radius:9999px;background:#10b981;border:3px solid white;box-shadow:0 1px 5px rgba(0,0,0,.4);"></div>
      </div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

function createDestIcon(): L.DivIcon {
  return L.divIcon({
    className: 'dest-location-marker',
    html: `
      <svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M14 0C6.268 0 0 6.268 0 14c0 9.333 12.418 20.597 12.95 21.098a1.5 1.5 0 0 0 2.1 0C15.582 34.597 28 23.333 28 14 28 6.268 21.732 0 14 0z" fill="#ef4444"/>
        <path d="M14 0C6.268 0 0 6.268 0 14c0 9.333 12.418 20.597 12.95 21.098a1.5 1.5 0 0 0 2.1 0C15.582 34.597 28 23.333 28 14 28 6.268 21.732 0 14 0z" fill="url(#destGrad)"/>
        <circle cx="14" cy="13" r="5.5" fill="white"/>
        <defs>
          <linearGradient id="destGrad" x1="4" y1="2" x2="24" y2="30" gradientUnits="userSpaceOnUse">
            <stop stop-color="#f87171"/>
            <stop offset="1" stop-color="#dc2626"/>
          </linearGradient>
        </defs>
      </svg>`,
    iconSize: [28, 36],
    iconAnchor: [14, 36],
    popupAnchor: [0, -36],
  });
}

// ── HTML escape helper ───────────────────────────────────────────────

function escapeHtml(str: string): string {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ── Props ────────────────────────────────────────────────────────────

interface LeafletMapProps {
  className?: string;
  isDarkMode?: boolean;
  showAQIOverlay?: boolean;
  showAQIStations?: boolean;
  /** M-U07: fires of the last 24 hours */
  showTitikApi?: boolean;
  /** M-U07: next sensor points of the pilot regions */
  showTitikSensor?: boolean;
  /** M-F138: wind arrows (in-app map) */
  showAngin?: boolean;
  showPOIs?: boolean;
  showMerchants?: boolean;
  highlightGreen?: boolean;
  mapStyle?: 'voyager' | 'osm' | 'satellite';
  /** Called with the map centre after every pan or zoom (debounced by Leaflet's moveend). */
  onViewChange?: (center: Coordinate, zoom: number) => void;
  activeFilter?: string | null;
  pollutant?: PollutantType;
  forecastHour?: number;
  // 'total' = absolute pollutant vs EPA breakpoints (default)
  // 'traffic' = the traffic part of each road on a fixed scale (lib/roadColors.trafficColor)
  roadDisplayMode?: RoadDisplayMode;
  onRoadLayerMeta?: (meta: RoadLayerMeta | null) => void;
  onPlaceSelect?: (poi: POI) => void;
  selectedPoiId?: string | null;
  /** Walking routes computed on the device: taps set start and destination (static field regions). */
  walkRouting?: boolean;
  onWalkRouting?: (s: WalkRoutingState) => void;
  /** Mode of the on-device routes: walking (least exhaust within a time budget) or motor (own + imposed exposure, zona napas). */
  routeMode?: 'walk' | 'motor';
  /** Route link (?rute=) played once when routing starts. */
  routeLink?: RouteLink | null;
  /** Fixed destination of the on-device routes (school picker); taps then set the start. */
  routeDest?: RouteDest | null;
  /** Departure as local "HH:MM" (null = now): decides whether the school zone applies to motor routes. */
  routeDepart?: string | null;
  /** Start of the on-device routes given by the app (e.g. the user's position) instead of a tap; needs routeDest. */
  routeStart?: Coordinate | null;
  /** T12-120: a tap on the map may set the route start (Beranda: only when Dari asks for the map). Default true. */
  routeKetukAsal?: boolean;
  /** T12-120: once a route to the destination is on screen, taps neither move its start nor its destination. */
  routeKunci?: boolean;
  /** Map inside a scrolling page: the wheel scrolls the page, Ctrl/Cmd + wheel zooms, +/- buttons shown. */
  wheelNeedsModifier?: boolean;
  /**
   * Where the map is created (default: the store's centre). Without it a page that sets the store's centre in an
   * effect makes the map fly there from the old centre, loading tiles at every zoom on the way (F1-13).
   */
  initialCenter?: Coordinate;
  /** Zoom the map is created at (default 15); with initialCenter from a ?pusat= view link. */
  initialZoom?: number;
}

// ── Inner map controller ─────────────────────────────────────────────

function MapController({
  isDarkMode,
  showAQIOverlay,
  showAQIStations,
  showTitikApi,
  showTitikSensor,
  showAngin,
  mapStyle,
  showPOIs,
  showMerchants,
  highlightGreen,
  activeFilter,
  pollutant,
  forecastHour,
  roadDisplayMode,
  onRoadLayerMeta,
  onPlaceSelect,
  selectedPoiId,
  walkRouting,
  onWalkRouting,
  routeMode,
  routeLink,
  routeDest,
  routeDepart,
  routeStart,
  routeKetukAsal,
  routeKunci,
  initialCenter,
}: Pick<LeafletMapProps, 'initialCenter' | 'isDarkMode' | 'showAQIOverlay' | 'showAQIStations' | 'showTitikApi' | 'showTitikSensor' | 'showAngin' | 'mapStyle' | 'showPOIs' | 'showMerchants' | 'highlightGreen' | 'activeFilter' | 'pollutant' | 'forecastHour' | 'roadDisplayMode' | 'onRoadLayerMeta' | 'onPlaceSelect' | 'selectedPoiId' | 'walkRouting' | 'onWalkRouting' | 'routeMode' | 'routeLink' | 'routeDest' | 'routeDepart' | 'routeStart' | 'routeKetukAsal' | 'routeKunci'>) {
  const map = useMap();
  const {
    center,
    userLocation,
    destination,
    destinationName,
    viewTarget,
    setViewTarget,
    routes,
    selectedRoute,
    isCalculatingRoutes,
    setDestination,
    navCameraMode,
    isFollowing,
    recenterNonce,
  } = useMapStore();

  // Live walk state (selectors keep re-renders scoped to what changes).
  const isTracking = useWalkStore((s) => s.isTracking);
  const walkPos = useWalkStore((s) => s.currentPosition);
  const heading = useWalkStore((s) => s.heading);
  const navFraction = useWalkStore((s) => s.navProgress?.fraction ?? 0);
  // Live compass (where the phone points) — drives the puck chevron. Falls back to
  // the movement-derived heading when no orientation sensor / permission.
  const deviceHeading = useDeviceHeading(isTracking);
  const puckHeading = deviceHeading ?? heading;

  // M-U16: the first touch, press or wheel on the map says the user is looking somewhere of their own choosing; a first
  // GPS fix that arrives after it leaves the view alone (mapStore.firstFixView)
  useEffect(() => {
    const el = map.getContainer();
    const tandai = () => useMapStore.getState().noteUserMovedMap();
    const jenis = ['pointerdown', 'touchstart', 'wheel'] as const;
    for (const j of jenis) el.addEventListener(j, tandai, { passive: true, once: true });
    return () => { for (const j of jenis) el.removeEventListener(j, tandai); };
  }, [map]);

  // Start from where the map really is, not from the store: the store centre can change between the map being
  // created and this controller mounting (e.g. a page setting its start area), and that change must still move the map.
  // M-F114: a page that opened the map at its own view (Beranda's last view after Back) keeps it: the store centre at that
  // moment counts as already shown, so only a later change (Pakai lokasiku, a search result) moves the map. Without it the
  // first run flew Beranda from Karangasem back to the region's home.
  const prevCenterRef = useRef<Coordinate>((() => {
    if (initialCenter) return { lat: center.lat, lng: center.lng };
    const c = map.getCenter(); return { lat: c.lat, lng: c.lng };
  })());
  const userMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const routeLayerRef = useRef(L.layerGroup());
  const traveledLayerRef = useRef(L.layerGroup());
  const followingRef = useRef(isFollowing);
  const camTargetRef = useRef<Coordinate | null>(null); // point the camera eases toward (look-ahead)
  const camBearingRef = useRef(0);                       // desired bearing: heading (heading-up) or 0 (north-up)
  const rafRef = useRef(0);                              // smooth-follow animation frame id
  const navZoomedRef = useRef(false);                    // did we snap to nav zoom this walk yet?

  const livePos = isTracking ? (walkPos ?? userLocation) : userLocation;

  // Attach layer groups once (traveled overlay sits above the route line)
  useEffect(() => {
    const routeLayer = routeLayerRef.current;
    const traveledLayer = traveledLayerRef.current;
    routeLayer.addTo(map);
    traveledLayer.addTo(map);
    return () => {
      routeLayer.remove();
      traveledLayer.remove();
    };
  }, [map]);

  // Click → set destination; drag → release the follow-cam during a walk
  useMapEvents({
    click(e) {
      // Walking-route mode takes every tap (start, then destination).
      const walkTap = (map as unknown as { __walkTap?: { tapAt(ll: L.LatLng): boolean; terkunci?(): boolean } }).__walkTap;
      if (walkTap && walkTap.tapAt(e.latlng)) return;
      if (isCalculatingRoutes) return;
      // Defer to a POI/cluster tap on the canvas layer before treating this as a
      // "set destination" click (sibling map handlers can't be stopped via DomEvent).
      const poiLayer = (map as unknown as { __poiCanvasLayer?: { tapAt(p: L.Point): boolean } }).__poiCanvasLayer;
      if (poiLayer && poiLayer.tapAt(e.containerPoint)) return;
      // Then to a road of the static field (opens its popup).
      const fieldTap = (map as unknown as { __fieldTap?: { tapAt(ll: L.LatLng): boolean } }).__fieldTap;
      if (fieldTap && fieldTap.tapAt(e.latlng)) return;
      // M-U01: with a road card open, a tap elsewhere on the map only closes the card
      if (kartuTerbuka()) { tutupKartu(); return; }
      // T12-120: with a route to the destination on screen a tap on the map never moves the destination either
      if (walkTap?.terkunci?.()) return;
      setDestination({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
    dragstart() {
      if (useWalkStore.getState().isTracking && followingRef.current) {
        useMapStore.getState().setFollowing(false);
      }
    },
  });

  // Camera sync (idle, non-tracking only — the follow-cam owns the camera while walking)
  useEffect(() => {
    if (isTracking) {
      prevCenterRef.current = center;
      return;
    }
    if (
      center.lat !== prevCenterRef.current.lat ||
      center.lng !== prevCenterRef.current.lng
    ) {
      try {
        const container = map.getContainer();
        if (!container || !document.body.contains(container)) return;
        if (!isFinite(center.lat) || !isFinite(center.lng)) return;
        map.flyTo([center.lat, center.lng], map.getZoom(), { duration: 0.8 });
        prevCenterRef.current = center;
      } catch { /* map already removed */ }
    }
  }, [center, map, isTracking]);

  // User puck marker — driven by the live walk position while tracking
  useEffect(() => {
    if (livePos) {
      if (!userMarkerRef.current) {
        userMarkerRef.current = L.marker([livePos.lat, livePos.lng], {
          icon: createUserIcon(),
          interactive: false,
          // not a control: without this Leaflet gives the puck role=button and tabindex=0 with no name (axe, M-U09)
          keyboard: false,
          zIndexOffset: 1000,
        }).addTo(map);
      } else {
        userMarkerRef.current.setLatLng([livePos.lat, livePos.lng]);
      }
      // Spin the chevron to where the phone points (compass), compensated for any
      // map rotation so it stays correct in both north-up and heading-up modes.
      const el = userMarkerRef.current.getElement();
      const rotor = el?.querySelector('.puck-rotor') as HTMLElement | null;
      if (rotor) {
        if (puckHeading == null) {
          rotor.style.opacity = '0';
        } else {
          rotor.style.opacity = '1';
          rotor.style.transform = `rotate(${(puckHeading - getMapBearing(map) + 360) % 360}deg)`;
        }
      }
    } else if (userMarkerRef.current) {
      userMarkerRef.current.remove();
      userMarkerRef.current = null;
    }
  }, [livePos, puckHeading, map]);

  // Keep the follow flag in a ref for the drag handler + rAF loop.
  useEffect(() => {
    followingRef.current = isFollowing;
  }, [isFollowing]);

  // Update the camera TARGET (a point a little ahead on the route) + desired
  // bearing whenever position / heading / route changes. This only writes refs —
  // the rAF loop below does the actual gliding, so there's no per-tick animation.
  useEffect(() => {
    const pos = walkPos ?? userLocation;
    if (!pos || !isFinite(pos.lat) || !isFinite(pos.lng)) return;
    let target: Coordinate = pos;
    const wps = selectedRoute?.waypoints;
    if (wps && wps.length >= 2) {
      const prog = routeProgress(pos, wps, selectedRoute?.distance_meters);
      if (prog) target = lookAheadPoint(wps, prog.snapped, prog.segIndex, LOOK_AHEAD_M);
    }
    camTargetRef.current = target;
    camBearingRef.current = navCameraMode === 'heading' && heading != null ? heading : 0;
  }, [walkPos, userLocation, heading, navCameraMode, selectedRoute]);

  // Smooth follow: ONE rAF loop eases the map toward the target at a FIXED zoom.
  // Zoom never changes automatically → it cannot pump in/out. Position is lerped
  // every frame (not panTo per GPS tick) → buttery, jitter-free motion.
  useEffect(() => {
    if (!isTracking || !isFollowing) return;
    let alive = true;
    const reduce = prefersReducedMotion();

    const loop = () => {
      if (!alive) return;
      const t = camTargetRef.current;
      if (t) {
        try {
          const container = map.getContainer();
          if (container && document.body.contains(container)) {
            if (!navZoomedRef.current) {
              // First frame of the walk: snap into the nav zoom, centered on the user.
              navZoomedRef.current = true;
              map.setView([t.lat, t.lng], NAV_ZOOM, { animate: false });
            } else {
              const c = map.getCenter();
              const dLat = t.lat - c.lat;
              const dLng = t.lng - c.lng;
              const ease = reduce ? 1 : CENTER_EASE;
              // Glide toward the target at the CURRENT zoom (respects user pinch).
              if (Math.abs(dLat) > 1e-6 || Math.abs(dLng) > 1e-6) {
                map.setView([c.lat + dLat * ease, c.lng + dLng * ease], map.getZoom(), { animate: false });
              }
            }
            // Heading-up: ease the bearing toward the desired one (no-op in north mode).
            const cb = getMapBearing(map);
            const db = ((camBearingRef.current - cb + 540) % 360) - 180;
            if (Math.abs(db) > 0.5) setMapBearing(map, cb + db * (reduce ? 1 : BEARING_EASE));
          }
        } catch { /* map removed mid-frame */ }
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => { alive = false; cancelAnimationFrame(rafRef.current); };
  }, [isTracking, isFollowing, map]);

  // Recenter FAB: re-snap to the nav zoom + re-center (the loop does it next frame).
  useEffect(() => {
    if (recenterNonce === 0) return;
    navZoomedRef.current = false;
  }, [recenterNonce]);

  // Reset camera state when a walk ends.
  useEffect(() => {
    if (!isTracking) {
      navZoomedRef.current = false;
      camTargetRef.current = null;
      camBearingRef.current = 0;
      setMapBearing(map, 0);
    }
  }, [isTracking, map]);

  // Destination marker
  useEffect(() => {
    if (destination) {
      const popupHtml = `<div class="text-sm"><p class="font-semibold">${escapeHtml(destinationName || 'Destination')}</p></div>`;
      if (!destMarkerRef.current) {
        destMarkerRef.current = L.marker([destination.lat, destination.lng], {
          icon: createDestIcon(),
          title: 'Tujuan rute',
          zIndexOffset: 900,
        })
          .bindPopup(popupHtml, { offset: [0, 0], closeButton: false, className: 'glass-popup' })
          .addTo(map);
      } else {
        destMarkerRef.current.setLatLng([destination.lat, destination.lng]);
        destMarkerRef.current.setPopupContent(popupHtml);
      }
    } else if (destMarkerRef.current) {
      destMarkerRef.current.remove();
      destMarkerRef.current = null;
    }
  }, [destination, destinationName, map]);

  // Fly to viewTarget (search POI select) — suppressed during a walk
  useEffect(() => {
    if (!viewTarget) return;
    if (!isTracking) {
      try {
        const container = map.getContainer();
        if (container && document.body.contains(container) && isFinite(viewTarget.lat) && isFinite(viewTarget.lng)) {
          map.flyTo([viewTarget.lat, viewTarget.lng], viewTarget.zoom ?? Math.max(map.getZoom(), 16), { duration: 0.8 });
        }
      } catch { /* map already removed */ }
    }
    setViewTarget(null);
  }, [viewTarget, map, setViewTarget, isTracking]);

  // Route polylines — dark casing + white edge + AQI-colored fill (the static line)
  useEffect(() => {
    routeLayerRef.current.clearLayers();
    if (routes.length === 0) return;

    // Unselected candidates: subtle dashed hints
    for (const route of routes) {
      if (selectedRoute?.id === route.id) continue;
      L.polyline(route.waypoints.map(toTuple), {
        color: getRouteColor(route),
        weight: 4,
        opacity: 0.32,
        dashArray: '3 9',
        lineCap: 'round',
      }).addTo(routeLayerRef.current);
    }

    if (!selectedRoute) return;
    const wps = selectedRoute.waypoints;
    if (wps.length < 2) return;
    const latlngs = wps.map(toTuple);

    // Casing + crisp white inner edge under the colored fill
    L.polyline(latlngs, { color: '#0b3b2e', weight: 11, opacity: 0.55, lineCap: 'round', lineJoin: 'round' }).addTo(routeLayerRef.current);
    L.polyline(latlngs, { color: '#ffffff', weight: 9, opacity: 0.28, lineCap: 'round', lineJoin: 'round' }).addTo(routeLayerRef.current);

    const segments = selectedRoute.vayu_score?.segments;
    if (segments && segments.length > 0) {
      // Base fill covers any gaps between AQI segments
      L.polyline(latlngs, { color: getRouteColor(selectedRoute), weight: 6, opacity: 0.85, lineCap: 'round', lineJoin: 'round' }).addTo(routeLayerRef.current);
      const total = wps.length;
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const nextFrac = i < segments.length - 1 ? segments[i + 1].fraction_along : 1.0;
        const startIdx = Math.max(0, Math.floor(seg.fraction_along * (total - 1)));
        const endIdx = Math.min(total - 1, Math.ceil(nextFrac * (total - 1)));
        if (endIdx <= startIdx) continue;
        const segPoints = latlngs.slice(startIdx, endIdx + 1);
        if (segPoints.length < 2) continue;
        L.polyline(segPoints, { color: getAQIColor(seg.aqi), weight: 6.5, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }).addTo(routeLayerRef.current);
      }
    } else {
      L.polyline(latlngs, { color: getRouteColor(selectedRoute), weight: 6.5, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }).addTo(routeLayerRef.current);
    }
  }, [routes, selectedRoute]);

  // Traveled portion dimmed (overpaint the walked part in slate) — updates per tick
  useEffect(() => {
    const grp = traveledLayerRef.current;
    grp.clearLayers();
    if (!isTracking || !selectedRoute || navFraction <= 0.01) return;
    const { traveled } = splitPathAtFraction(selectedRoute.waypoints, navFraction);
    if (traveled.length >= 2) {
      L.polyline(traveled.map(toTuple), { color: '#94a3b8', weight: 6.5, opacity: 0.72, lineCap: 'round', lineJoin: 'round' }).addTo(grp);
    }
  }, [navFraction, selectedRoute, isTracking]);

  // Fit bounds to routes (only when the route set changes, never mid-walk)
  const prevRouteIdsRef = useRef('');
  useEffect(() => {
    if (routes.length === 0 || isTracking) return;
    const ids = routes.map((r) => r.id).join(',');
    if (ids === prevRouteIdsRef.current) return;
    prevRouteIdsRef.current = ids;

    const bounds = L.latLngBounds(
      routes.flatMap((r) => r.waypoints.map(toTuple)),
    );
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16, animate: true });
  }, [routes, map, isTracking]);

  // Road pollution overlay. MapLibre GL vector tiles (crisp GPU render, modes switch
  // client-side) handle the current-data Total/Δ views for EVERY pollutant. The
  // viewport-relative Kontras mode and forecast hours stay on the vector layer.
  // VectorGrid (MVT) now renders total / delta / contrast for current data; the dynamic
  // vector layer is only needed for forecast hours (tiles are current-data only).
  // M-U08: with the static field the forecast is drawn by the field layer itself; the old server layer never runs
  const useMvt = FIELD_STATIC || (forecastHour || 0) === 0;
  const mvtMeta = useRoadMvtLayer(
    map,
    !!showAQIOverlay && useMvt && !FIELD_STATIC,
    pollutant || 'aqi',
    roadDisplayMode || 'total',
  );
  const fieldMeta = useFieldLayer(
    map,
    !!showAQIOverlay && useMvt && FIELD_STATIC,
    pollutant || 'aqi',
    roadDisplayMode || 'total',
    !!routeLink,
    forecastHour || 0,
  );
  const vectorMeta = useRoadPollutionLayer(
    map,
    !!showAQIOverlay && !useMvt,
    pollutant || 'aqi',
    forecastHour || 0,
    roadDisplayMode || 'total',
  );
  const roadMeta = useMvt ? (FIELD_STATIC ? fieldMeta : mvtMeta) : vectorMeta;
  // N-21: outside the pilot regions, exhaust per road computed on the phone (zoom 13+, indicative)
  // M-U07: optional layers of the in-app map
  useTitikApiPeta(map, !!showTitikApi);
  useTitikSensorPeta(map, !!showTitikSensor);
  useAnginPeta(map, !!showAngin, !!isDarkMode, mapStyle === 'satellite');
  // M-U05: attribution visible at load, folded to (i) after 5 s or the first touch
  useEffect(() => lipatAtribusi(map), [map]);
  // M-F103: outside the pilot exhaust and Udara total are computed on the phone (indicative); the page already turned
  // NO2 + total into ISPU, and harga hirup draws nothing there
  useNationalExhaust(map, !!showAQIOverlay && useMvt && FIELD_STATIC, undefined, { pollutant: pollutant || 'aqi', mode: roadDisplayMode || 'total' });
  useWalkRouting(map, !!walkRouting, onWalkRouting, routeMode ?? 'walk', routeLink, routeDest, routeDepart, routeStart, routeKetukAsal ?? true, routeKunci ?? false);

  // Forward road layer meta to parent
  useEffect(() => {
    onRoadLayerMeta?.(roadMeta);
  }, [roadMeta, onRoadLayerMeta]);

  // Interactive WAQI station markers (replaces raster tile overlay)
  useAQIStationLayer(map, !!showAQIStations);
  useMapAttribution(map, ROAD_ATTRIBUTION, !!showAQIOverlay);
  useMapAttribution(map, WAQI_ATTRIBUTION, !!showAQIStations);

  // Render the POI layer when Places OR Ruang Hijau is on. When only Ruang Hijau is on
  // (Places off), POILayer shows ONLY green spaces (still glowing). Both off → nothing.
  const showPOILayer = showPOIs || highlightGreen;
  return showPOILayer ? (
    <POILayer
      visible={showPOILayer}
      activeFilter={activeFilter}
      onPlaceSelect={onPlaceSelect}
      showMerchants={showMerchants}
      highlightGreen={highlightGreen}
      greenOnly={highlightGreen && !showPOIs}
      selectedPoiId={selectedPoiId}
      isDark={!!isDarkMode}
    />
  ) : null;
}

// ── Navigation overlay controls (recenter + camera mode) ─────────────

function NavControls() {
  const isTracking = useWalkStore((s) => s.isTracking);
  const isFollowing = useMapStore((s) => s.isFollowing);
  const navCameraMode = useMapStore((s) => s.navCameraMode);
  const recenter = useMapStore((s) => s.recenter);
  const toggleNavCameraMode = useMapStore((s) => s.toggleNavCameraMode);

  if (!isTracking) return null;

  return (
    <div
      className="pointer-events-none absolute right-3 z-[1100] flex flex-col gap-2"
      style={{ bottom: 'calc(env(safe-area-inset-bottom) + 11rem)' }}
    >
      {!isFollowing && (
        <button
          type="button"
          onClick={recenter}
          aria-label="Pusatkan ke lokasi saya"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-primary-600 shadow-lg ring-1 ring-black/5 backdrop-blur transition active:scale-95 dark:bg-gray-900/90 dark:text-primary-400"
        >
          <LocateFixed className="h-5 w-5" />
        </button>
      )}
      <button
        type="button"
        onClick={toggleNavCameraMode}
        aria-label={navCameraMode === 'heading' ? 'Mode arah-perjalanan (ketuk untuk Utara di atas)' : 'Mode Utara di atas (ketuk untuk arah-perjalanan)'}
        className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-gray-700 shadow-lg ring-1 ring-black/5 backdrop-blur transition active:scale-95 dark:bg-gray-900/90 dark:text-gray-200"
      >
        {navCameraMode === 'heading'
          ? <Navigation className="h-5 w-5 text-primary-600 dark:text-primary-400" />
          : <Compass className="h-5 w-5" />}
      </button>
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────

export default function LeafletMap({
  className = '',
  isDarkMode = false,
  showAQIOverlay = false,
  showAQIStations = false,
  showTitikApi = false,
  showTitikSensor = false,
  showAngin = false,
  showPOIs = true,
  showMerchants = true,
  highlightGreen = false,
  mapStyle = 'voyager',
  activeFilter = null,
  pollutant = 'aqi',
  forecastHour = 0,
  roadDisplayMode = 'total',
  onRoadLayerMeta,
  onPlaceSelect,
  selectedPoiId = null,
  onViewChange,
  walkRouting = false,
  onWalkRouting,
  routeMode = 'walk',
  routeLink = null,
  routeDest = null,
  routeDepart = null,
  routeStart = null,
  routeKetukAsal = true,
  routeKunci = false,
  wheelNeedsModifier = false,
  initialCenter,
  initialZoom = 15,
}: LeafletMapProps) {
  const { center: storeCenter } = useMapStore();
  const [center] = useState<Coordinate>(() => initialCenter ?? storeCenter);
  const base = basemap(mapStyle, isDarkMode);
  // F1-13, F1-51: over a static-field region the base map waits for the first colored roads (or a field failure), so its
  // tiles do not compete with the field for a slow connection; elsewhere it loads at once.
  // M-F04: with a route link the map opens on the link's ends, not on the region's home, so test the start: a link that
  // starts outside the regions (a national route, or one refused as too far) has no field to wait for
  const [baseOn, setBaseOn] = useState(() => !(FIELD_STATIC && !!showAQIOverlay && petaDasarMenunggu(routeLink ? routeLink.from : center, FIELD_REGIONS)));
  // a route link: the base map also waits for the first route, which needs the walking graph (F1-53)
  const waitRoute = !!routeLink;
  useEffect(() => (baseOn ? undefined : onFirstDraw(() => setBaseOn(true), window, undefined, waitRoute)), [baseOn, waitRoute]);
  const [internalMeta, setInternalMeta] = useState<RoadLayerMeta | null>(null);
  // the element holding the map and the page's overlay buttons: the road card is drawn there, above those buttons
  const [wadah, setWadah] = useState<HTMLElement | null>(null);

  return (
    <div
      ref={(el) => { const p = el?.parentElement ?? null; if (p !== wadah) setWadah(p); }}
      className={className}
      role="region"
      aria-label="Peta kualitas udara interaktif. Ketuk jalan berwarna untuk angkanya; ketuk tempat lain untuk memilih tujuan."
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 0,
        width: '100%',
        height: '100%',
        background: isDarkMode ? '#0f172a' : '#f8fafc',
      }}
    >
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={initialZoom}
        // M-F11: the map's own lower zoom limit, so a layer that starts at zoom 13 (national exhaust) cannot hold a route
        // link's fit at 13 before the base map has loaded (Tabanan-Kuta showed only the middle of the route)
        minZoom={PETA_MIN_ZOOM}
        style={{ width: '100%', height: '100%', position: 'relative', zIndex: 0 }}
        zoomControl={false}
        attributionControl
        {...PETA_HEMAT}
        {...({ rotate: true, rotateControl: false, touchRotate: false, bearing: 0 } as Record<string, unknown>)}
      >
        {baseOn && <BasemapLayer raster={base} dark={isDarkMode} vector={FIELD_STATIC && mapStyle !== 'satellite'} />}
        {onViewChange && <ViewReporter onViewChange={onViewChange} />}
        <PopupLinkDalamAplikasi />
        {wheelNeedsModifier && <WheelGuard />}
        <MapController
          isDarkMode={isDarkMode}
          showAQIOverlay={showAQIOverlay}
          showAQIStations={showAQIStations}
          showTitikApi={showTitikApi}
          showAngin={showAngin}
          mapStyle={mapStyle}
          showTitikSensor={showTitikSensor}
          showPOIs={showPOIs}
          showMerchants={showMerchants}
          highlightGreen={highlightGreen}
          activeFilter={activeFilter}
          pollutant={pollutant}
          forecastHour={forecastHour}
          roadDisplayMode={roadDisplayMode}
          onRoadLayerMeta={(meta) => {
            setInternalMeta(meta);
            onRoadLayerMeta?.(meta);
          }}
          onPlaceSelect={onPlaceSelect}
          selectedPoiId={selectedPoiId}
          walkRouting={walkRouting}
          onWalkRouting={onWalkRouting}
          routeMode={routeMode}
          routeLink={routeLink}
          routeDest={routeDest}
          routeDepart={routeDepart}
          routeStart={routeStart}
          routeKetukAsal={routeKetukAsal}
          routeKunci={routeKunci}
          initialCenter={initialCenter}
        />
      </MapContainer>
      {FIELD_STATIC && <KartuRuas wadah={wadah} />}
      <NavControls />
      {/* legacy GCN legend of the server road layer; the static field (production) has no GCN part */}
      {!FIELD_STATIC && showAQIOverlay && internalMeta && (internalMeta.gcn_applied_count ?? 0) > 0 && (
        <GCNConfidenceLegend
          gcnCount={internalMeta.gcn_applied_count ?? 0}
          totalCount={internalMeta.count}
        />
      )}
      {/* L-3: loading badge while road-aqi fetch is in flight */}
      {showAQIOverlay && internalMeta?.isFetching && (
        <div
          className="pointer-events-none absolute left-1/2 top-3 z-[1000] -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-white backdrop-blur"
          role="status"
          aria-live="polite"
        >
          <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-400 align-middle mr-2" />
          Memuat AQI jalan…
        </div>
      )}
    </div>
  );
}

/**
 * M-F114: links inside map popups (plain <a href> built by Leaflet layers, e.g. "Lihat kualitas udara kab/kota ini") open
 * inside the app with the router, so Back returns to the same map instead of loading Breeva again from the start.
 */
function PopupLinkDalamAplikasi() {
  const map = useMap();
  const navigate = useNavigate();
  useEffect(() => {
    const el = map.getContainer();
    const klik = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || !a.closest('.leaflet-popup') || e.button !== 0) return;
      const ke = tautanDalam(a.getAttribute('href') || '', window.location.origin, { target: a.target, modifier: e.ctrlKey || e.metaKey || e.shiftKey || e.altKey });
      if (!ke) return;
      e.preventDefault();
      navigate(ke);
    };
    el.addEventListener('click', klik);
    return () => el.removeEventListener('click', klik);
  }, [map, navigate]);
  return null;
}

function ViewReporter({ onViewChange }: { onViewChange: (center: Coordinate, zoom: number) => void }) {
  const map = useMap();
  useEffect(() => {
    const report = () => { const c = map.getCenter(); onViewChange({ lat: c.lat, lng: c.lng }, map.getZoom()); };
    map.on('moveend', report);
    report();
    return () => { map.off('moveend', report); };
  }, [map, onViewChange]);
  return null;
}
