import { useEffect } from 'react';
import L from 'leaflet';
import { fieldBase } from '../../lib/field/source';
import { arahMataAngin, jamTerdekat, panahLayar, windAt, type WindFile } from '../../lib/nasional/angin';
import { bentukPanah, opasitasPanah } from '../../lib/nasional/petaPantau';

/** Screen spacing of the arrows, px. */
export const JARAK_PANAH = 96;

/**
 * M-F138: wind direction on the in-app map (replaces the green-space highlight). The national wind file of /pantau
 * (ECMWF through Open-Meteo, hourly), the hour closest to now, drawn as arrows pointing where the wind blows on one canvas
 * in screen pixels: redrawn when a pan or zoom ends, hidden during the zoom animation (leaflet-zoom-hide), so a gesture
 * costs nothing. A small label under the search bar names the wind at the centre of the map (the bottom of the map is under the sheet).
 */
class LapisanAnginLayar extends L.Layer {
  private canvas: HTMLCanvasElement | null = null;
  private label: HTMLDivElement | null = null;
  private wind: WindFile | null = null;
  private jam = 0;
  private gelap: boolean;
  constructor(gelap: boolean) { super(); this.gelap = gelap; }
  onAdd(map: L.Map) {
    this.canvas = L.DomUtil.create('canvas', 'leaflet-zoom-hide');
    this.canvas.style.pointerEvents = 'none';
    map.getPane('overlayPane')!.appendChild(this.canvas);
    this.label = L.DomUtil.create('div', '');
    this.label.setAttribute('data-angin-label', '');
    Object.assign(this.label.style, { position: 'absolute', left: '50%', top: '76px', transform: 'translateX(-50%)', zIndex: '650', pointerEvents: 'none',
      padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: '600', whiteSpace: 'nowrap', display: 'none',
      background: this.gelap ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)', color: this.gelap ? '#bae6fd' : '#075985', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' });
    map.getContainer().appendChild(this.label);
    map.on('moveend zoomend resize viewreset', this.gambar, this);
    this.gambar();
    return this;
  }
  onRemove(map: L.Map) {
    map.off('moveend zoomend resize viewreset', this.gambar, this);
    this.canvas?.remove(); this.canvas = null;
    this.label?.remove(); this.label = null;
    return this;
  }
  setWind(w: WindFile) { this.wind = w; this.jam = jamTerdekat(w); this.gambar(); }
  private gambar() {
    const map = (this as unknown as { _map?: L.Map })._map;
    const c = this.canvas;
    if (!map || !c) return;
    const size = map.getSize();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size.x * dpr; c.height = size.y * dpr;
    c.style.width = `${size.x}px`; c.style.height = `${size.y}px`;
    L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size.x, size.y);
    if (!this.wind) return;
    const panah = panahLayar(this.wind, this.jam, size.x, size.y, JARAK_PANAH, (x, y) => { const ll = map.containerPointToLatLng([x, y]); return [ll.lng, ll.lat]; });
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [warna, tebal] of [[this.gelap ? 'rgba(15,23,42,0.8)' : 'rgba(255,255,255,0.9)', 5], [this.gelap ? '#7dd3fc' : '#0369a1', 2.5]] as const) {
      g.strokeStyle = warna; g.lineWidth = tebal;
      for (const p of panah) {
        g.globalAlpha = Math.max(0.7, opasitasPanah(p.speed)); // city views: light wind must still read
        g.beginPath();
        bentukPanah(p.x, p.y, p.from, 22).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    const ctr = map.getCenter();
    const a = windAt(this.wind, ctr.lng, ctr.lat, this.jam);
    if (this.label) {
      this.label.style.display = a ? '' : 'none';
      if (a) this.label.textContent = `Angin dari ${arahMataAngin(a.from)} · ${(a.speed * 3.6).toLocaleString('id-ID', { maximumFractionDigits: 0 })} km/jam (prakiraan)`;
    }
  }
}

export function useAnginPeta(map: L.Map | null, enabled: boolean, gelap: boolean) {
  useEffect(() => {
    if (!map || !enabled) return;
    let batal = false;
    const l = new LapisanAnginLayar(gelap).addTo(map);
    fetch(`${fieldBase()}/v/nasional/angin.json`).then((r) => (r.ok ? r.json() : null)).then((w: WindFile | null) => {
      if (!batal && w) l.setWind(w);
    }).catch(() => { /* offline: no wind arrows */ });
    return () => { batal = true; l.remove(); };
  }, [map, enabled, gelap]);
}
