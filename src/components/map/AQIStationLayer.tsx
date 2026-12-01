import { useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import { waqiCredit } from '../../lib/attribution';
import { bboxParam, coarseBbox, stationAsBadge } from '../../lib/stationBbox';
import { ambilJson } from '../../lib/ambilJson';

// ── Types ────────────────────────────────────────────────────────────

interface WAQIStation {
  lat: number;
  lon: number;
  uid: number;
  aqi: string;
  station: { name: string; time: string };
}

interface WAQIFeedData {
  aqi: number;
  idx: number;
  dominentpol: string;
  attributions: Array<{ url: string; name: string }>;
  city: { geo: number[]; name: string; url: string };
  iaqi: Record<string, { v: number }>;
  time: { s: string; tz: string; iso: string };
}

// ── Constants ────────────────────────────────────────────────────────
// 2026-05-24 SECURITY FIX: frontend no longer calls WAQI directly with
// VITE_WAQI_TOKEN (which was bundled publicly). Now hits server-side
// proxy endpoints /api/vayu/waqi-stations + /api/vayu/waqi-feed which
// use server-side WAQI_TOKENS (token rotator).

const PROXY_STATIONS = '/api/vayu/waqi-stations';
const PROXY_FEED = '/api/vayu/waqi-feed';
const DEBOUNCE_MS = 300;
const BOUNDS_TTL = 5 * 60_000;
const FEED_TTL = 10 * 60_000;

// ── Caches ───────────────────────────────────────────────────────────

const boundsCache = new Map<string, { data: WAQIStation[]; ts: number }>();
const feedCache = new Map<number, { data: WAQIFeedData; ts: number }>();

// ── AQI helpers ──────────────────────────────────────────────────────

function aqiColor(aqi: number): string {
  if (aqi <= 50) return '#22c55e';
  if (aqi <= 100) return '#eab308';
  if (aqi <= 150) return '#f97316';
  if (aqi <= 200) return '#ef4444';
  if (aqi <= 300) return '#a855f7';
  return '#7f1d1d';
}

function aqiLabel(aqi: number): string {
  if (aqi <= 50) return 'Baik';
  if (aqi <= 100) return 'Sedang';
  if (aqi <= 150) return 'Tidak sehat bagi kelompok sensitif';
  if (aqi <= 200) return 'Tidak sehat';
  if (aqi <= 300) return 'Sangat tidak sehat';
  return 'Berbahaya';
}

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

async function fetchFeed(uid: number): Promise<WAQIFeedData | null> {
  const cached = feedCache.get(uid);
  if (cached && Date.now() - cached.ts < FEED_TTL) return cached.data;

  const json = await ambilJson<{ status: string; data: WAQIFeedData }>(`${PROXY_FEED}?uid=${uid}`);
  if (!json || json.status !== 'ok') return null;

  feedCache.set(uid, { data: json.data, ts: Date.now() });
  return json.data;
}

// ── Popup builders ───────────────────────────────────────────────────

const PLABEL: Record<string, string> = {
  pm25: 'PM2.5', pm10: 'PM10', o3: 'O₃', no2: 'NO₂', so2: 'SO₂', co: 'CO',
};

function esc(s: string) { return s.replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function timeAgo(iso: string): string {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'baru saja';
  if (mins < 60) return `${mins} menit lalu`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} jam lalu`;
  return `${Math.floor(hrs / 24)} hari lalu`;
}

function popupHtml(d: WAQIFeedData): string {
  const color = aqiColor(d.aqi);
  const label = aqiLabel(d.aqi);
  const name = esc(d.city.name);

  const src = waqiCredit(d.attributions, esc);

  const ago = timeAgo(d.time.iso);

  return `<div style="min-width:200px;max-width:260px;font-family:system-ui,-apple-system,sans-serif">
    <div style="font-weight:700;font-size:13px;line-height:1.3">${name}</div>
    <div style="font-size:11px;color:#475569;margin-bottom:6px">Stasiun WAQI · diperbarui ${ago}</div>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
      <div style="min-width:42px;height:42px;border-radius:10px;background:${color};display:flex;align-items:center;justify-content:center;color:#111;font-weight:800;font-size:16px">${d.aqi}</div>
      <div>
        <div style="font-size:12px;font-weight:700;color:#111">AQI AS · ${label}</div>
        <div style="font-size:11px;color:#475569">Polutan utama: ${esc(PLABEL[d.dominentpol] ?? d.dominentpol)}</div>
      </div>
    </div>
    <div style="font-size:11px;color:#334155;margin-bottom:4px">Indeks AS dari WAQI, bukan ISPU. Angka jalan di peta Breeva memakai ISPU dan µg/m³.</div>
    <div style="font-size:10px;color:#475569;border-top:1px solid #e2e8f0;padding-top:4px;margin-top:4px">${src}</div>
  </div>`;
}

/** M-F112: when the station's own feed cannot be read, the popup still shows what the station list gave (name, AQI AS, time). */
function stasiunHtml(s: WAQIStation): string {
  const val = parseInt(s.aqi, 10);
  const ada = Number.isFinite(val) && val >= 0;
  const color = ada ? aqiColor(val) : '#cbd5e1';
  const ago = timeAgo(s.station?.time ?? '');
  return `<div style="min-width:200px;max-width:260px;font-family:system-ui,-apple-system,sans-serif">
    <div style="font-weight:700;font-size:13px;line-height:1.3">${esc(s.station?.name ?? 'Stasiun WAQI')}</div>
    <div style="font-size:11px;color:#475569;margin-bottom:6px">Stasiun WAQI${ago ? ` · diperbarui ${ago}` : ''}</div>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
      <div style="min-width:42px;height:42px;border-radius:10px;background:${color};display:flex;align-items:center;justify-content:center;color:#111;font-weight:800;font-size:16px">${ada ? val : '-'}</div>
      <div style="font-size:12px;font-weight:700;color:#111">AQI AS${ada ? ` · ${aqiLabel(val)}` : ''}</div>
    </div>
    <div style="font-size:11px;color:#334155">Rincian polutan stasiun ini belum tersedia dari WAQI. Indeks AS, bukan ISPU.</div>
    <div style="font-size:10px;color:#475569;border-top:1px solid #e2e8f0;padding-top:4px;margin-top:4px">Sumber: World Air Quality Index Project</div>
  </div>`;
}

function loadingHtml(name: string): string {
  return `<div style="min-width:180px;font-family:system-ui;text-align:center;padding:8px">
    <div style="font-weight:600;font-size:13px;margin-bottom:8px">${esc(name)}</div>
    <div style="font-size:12px;color:#64748b">Memuat…</div>
  </div>`;
}

// ── Hook ─────────────────────────────────────────────────────────────

export function useAQIStationLayer(map: L.Map, visible: boolean): void {
  const groupRef = useRef(L.layerGroup());
  const rendererRef = useRef(L.canvas({ padding: 0.3 }));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 2026-05-24 SECURITY: VITE_WAQI_TOKEN removed. All WAQI calls go through server-side proxy.

  const update = useCallback(async () => {
    const stations = await fetchBounds(map.getBounds());
    groupRef.current.clearLayers();

    for (const s of stations) {
      const val = parseInt(s.aqi, 10);
      if (isNaN(val) || val < 0) continue;
      // M-U17 (Tristan, 27 Nov): stations show everywhere. M-U03 had hidden them outside the pilot regions because a bare
      // number read as a Breeva value; the badge now says "AQI AS" and the popup names WAQI, so they stay visible.
      const color = aqiColor(val);

      if (!stationAsBadge(map.getZoom())) {
        // zoomed out: a dot on the canvas, the number on a tap
        const dot = L.circleMarker([s.lat, s.lon], { renderer: rendererRef.current, radius: 6, color: '#ffffff', weight: 1.5, fillColor: color, fillOpacity: 0.95, bubblingMouseEvents: false });
        dot.bindTooltip(`Stasiun WAQI: ${s.station.name} · AQI AS ${val}`);
        dot.on('click', async () => {
          dot.bindPopup(loadingHtml(s.station.name), { maxWidth: 300, className: 'aqi-station-popup' }).openPopup();
          const feed = await fetchFeed(s.uid);
          dot.setPopupContent(feed ? popupHtml(feed) : stasiunHtml(s));
        });
        groupRef.current.addLayer(dot);
        continue;
      }

      const icon = L.divIcon({
        className: 'aqi-badge-wrapper',
        html: `<div class="aqi-badge" style="background:${color}">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17.7 7.7a7.5 7.5 0 1 0-10.6 10.6L12 23l4.9-4.7a7.5 7.5 0 0 0 .8-10.6z"/><circle cx="12" cy="12" r="3"/></svg>
          <span>${val}</span><small style="font-size:8px;font-weight:700;margin-left:2px;opacity:.9">AQI AS</small>
        </div>`,
        iconSize: [72, 24],
        iconAnchor: [36, 12],
        popupAnchor: [0, -14],
      });

      const marker = L.marker([s.lat, s.lon], {
        icon,
        bubblingMouseEvents: false,
        zIndexOffset: val, // higher AQI on top
      });

      marker.on('click', async () => {
        marker
          .bindPopup(loadingHtml(s.station.name), { maxWidth: 300, className: 'aqi-station-popup' })
          .openPopup();

        const feed = await fetchFeed(s.uid);
        marker.setPopupContent(
          feed
            ? popupHtml(feed)
            : stasiunHtml(s),
        );
      });

      groupRef.current.addLayer(marker);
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
