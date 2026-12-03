import { useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import { bboxParam, coarseBbox } from '../../lib/stationBbox';
import { ambilJson } from '../../lib/ambilJson';

// ── Types ────────────────────────────────────────────────────────────

interface WAQIStation {
  lat: number;
  lon: number;
  uid: number;
  aqi: string;
  station: { name: string; time: string };
}

// ── Constants ────────────────────────────────────────────────────────
// 2026-05-24 SECURITY FIX: frontend no longer calls WAQI directly with
// VITE_WAQI_TOKEN (which was bundled publicly). Now hits server-side
// proxy endpoint /api/vayu/waqi-stations, which
// uses server-side WAQI_TOKENS (token rotator).

const PROXY_STATIONS = '/api/vayu/waqi-stations';
const DEBOUNCE_MS = 300;
const BOUNDS_TTL = 5 * 60_000;

// ── Caches ───────────────────────────────────────────────────────────

const boundsCache = new Map<string, { data: WAQIStation[]; ts: number }>();

// ── Fetch helpers (via Vercel proxy, no token in browser) ────────────

async function fetchBounds(bounds: L.LatLngBounds): Promise<WAQIStation[]> {
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();
  // only a coarse cell around the view leaves the device (F1-22); it also serves as the cache key
  const key = bboxParam(coarseBbox({ south: sw.lat, west: sw.lng, north: ne.lat, east: ne.lng }));

  const cached = boundsCache.get(key);
  if (cached && Date.now() - cached.ts < BOUNDS_TTL) return cached.data;
  // a second call for the same cell while the first is on its way shares that request
  const pending = inflight.get(key);
  if (pending) return pending;

  const p = (async () => {
    // M-F104: offline or a failing proxy keeps the last stations (or none) instead of an unhandled rejection
    const json = await ambilJson<{ status: string; data: WAQIStation[] }>(`${PROXY_STATIONS}?bbox=${encodeURIComponent(key)}`);
    if (!json || json.status !== 'ok') return cached?.data ?? [];
    boundsCache.set(key, { data: json.data, ts: Date.now() });
    return json.data as WAQIStation[];
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

const inflight = new Map<string, Promise<WAQIStation[]>>();

// ── Popup builders ───────────────────────────────────────────────────

function esc(s: string) { return s.replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// ── Hook ─────────────────────────────────────────────────────────────

/**
 * T12-108 (Tristan 3 Dec, rehearsal and follow-up): every WAQI station stays on the map, as a plain dot in the style of
 * Area buta sensor's sensor dots, with no AQI number, no AQI colour and no per-station feed (the US index next to
 * Breeva's ISPU and µg/m³ confused the demo; raw WAQI readings are not republished, docs/DATA_SOURCES.md). A tap names
 * the station and its source.
 */
function titikStasiunHtml(s: WAQIStation): string {
  return `<div style="min-width:160px;max-width:240px;font-family:system-ui,-apple-system,sans-serif">
    <div style="font-weight:700;font-size:13px;line-height:1.3">${esc(s.station?.name ?? 'Stasiun pemantau')}</div>
    <div style="font-size:11px;color:#475569">Stasiun pemantau resmi (lokasi dari World Air Quality Index Project)</div>
  </div>`;
}

export function useAQIStationLayer(map: L.Map, visible: boolean): void {
  const groupRef = useRef(L.layerGroup());
  const rendererRef = useRef(L.canvas({ padding: 0.3 }));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 2026-05-24 SECURITY: VITE_WAQI_TOKEN removed. All WAQI calls go through server-side proxy.

  const update = useCallback(async () => {
    const stations = await fetchBounds(map.getBounds());
    groupRef.current.clearLayers();

    for (const s of stations) {
      if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
      // every station, also one without a current value: the dot says where a station stands, not what it reads
      const dot = L.circleMarker([s.lat, s.lon], { renderer: rendererRef.current, radius: 5, color: '#0c4a6e', weight: 1.5, fillColor: '#22d3ee', fillOpacity: 0.95, bubblingMouseEvents: false });
      dot.bindTooltip(`Stasiun pemantau: ${s.station?.name ?? ''}`);
      dot.bindPopup(titikStasiunHtml(s), { maxWidth: 260, className: 'aqi-station-popup' });
      groupRef.current.addLayer(dot);
    }
  }, [map]);

  const schedule = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(update, DEBOUNCE_MS);
  }, [update]);

  useEffect(() => {
    const group = groupRef.current; // created once (useRef above); the cleanup uses the same group
    if (visible) {
      group.addTo(map);
      update();
      map.on('moveend', schedule);
    } else {
      group.clearLayers();
      group.remove();
      map.off('moveend', schedule);
    }

    return () => {
      map.off('moveend', schedule);
      group.clearLayers();
      group.remove();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [visible, map, update, schedule]);
}
