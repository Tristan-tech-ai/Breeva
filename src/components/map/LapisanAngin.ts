import { useEffect } from 'react';
import L from 'leaflet';
import { fieldBase } from '../../lib/field/source';
import { arahMataAngin, gerakPartikel, jamTerdekat, jumlahPartikel, medanLayar, windAt, type MedanLayar, type Partikel, type WindFile } from '../../lib/nasional/angin';

/** Screen spacing of the wind grid the particles read, px. */
export const SEL_MEDAN = 24;
/** Frames a second of the particle animation (leaflet-velocity draws at 15; 20 reads smoother, the work per frame is small). */
const FPS = 20;

/**
 * M-F138 + M-F141: wind on the in-app map. The national wind file of /pantau (ECMWF through Open-Meteo, hourly), the hour
 * closest to now, drawn as thin flowing particles with fading trails (as earth.nullschool, Windy and leaflet-velocity),
 * not arrows. As leaflet-velocity does, the animation stops and the canvas clears when a pan or zoom starts, and starts
 * again from a fresh field when it ends, so a gesture costs nothing; it also pauses while the tab is hidden. With
 * prefers-reduced-motion the particles are drawn once as short still streaks. A label under the search bar names the wind
 * at the centre of the map.
 */
class LapisanAnginPartikel extends L.Layer {
  private canvas: HTMLCanvasElement | null = null;
  private label: HTMLDivElement | null = null;
  private wind: WindFile | null = null;
  private jam = 0;
  private medan: MedanLayar | null = null;
  private partikel: Partikel[] = [];
  private raf = 0;
  private terakhir = 0;
  private gelap: boolean;
  private diam: boolean;
  constructor(gelap: boolean) {
    super();
    this.gelap = gelap;
    this.diam = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  onAdd(map: L.Map) {
    this.canvas = L.DomUtil.create('canvas', 'leaflet-zoom-hide');
    this.canvas.style.pointerEvents = 'none';
    this.canvas.setAttribute('data-angin-partikel', '');
    map.getPane('overlayPane')!.appendChild(this.canvas);
    this.label = L.DomUtil.create('div', '');
    this.label.setAttribute('data-angin-label', '');
    Object.assign(this.label.style, { position: 'absolute', left: '50%', top: '76px', transform: 'translateX(-50%)', zIndex: '650', pointerEvents: 'none',
      padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: '600', whiteSpace: 'nowrap', display: 'none',
      background: this.gelap ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)', color: this.gelap ? '#bae6fd' : '#075985', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' });
    map.getContainer().appendChild(this.label);
    map.on('movestart zoomstart', this.henti, this);
    map.on('moveend zoomend resize viewreset', this.mulai, this);
    document.addEventListener('visibilitychange', this.mulaiAtauHenti);
    this.mulai();
    return this;
  }
  onRemove(map: L.Map) {
    this.henti();
    map.off('movestart zoomstart', this.henti, this);
    map.off('moveend zoomend resize viewreset', this.mulai, this);
    document.removeEventListener('visibilitychange', this.mulaiAtauHenti);
    this.canvas?.remove(); this.canvas = null;
    this.label?.remove(); this.label = null;
    return this;
  }
  setWind(w: WindFile) { this.wind = w; this.jam = jamTerdekat(w); this.mulai(); }
  private mulaiAtauHenti = () => { if (document.hidden) this.henti(); else this.mulai(); };
  private henti() {
    cancelAnimationFrame(this.raf); this.raf = 0;
    const c = this.canvas;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  }
  private mulai() {
    const map = (this as unknown as { _map?: L.Map })._map;
    const c = this.canvas;
    if (!map || !c) return;
    this.henti();
    const size = map.getSize();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size.x * dpr; c.height = size.y * dpr;
    c.style.width = `${size.x}px`; c.style.height = `${size.y}px`;
    L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ctr = map.getCenter();
    const a = this.wind ? windAt(this.wind, ctr.lng, ctr.lat, this.jam) : null;
    if (this.label) {
      this.label.style.display = a ? '' : 'none';
      if (a) this.label.textContent = `Angin dari ${arahMataAngin(a.from)} · ${(a.speed * 3.6).toLocaleString('id-ID', { maximumFractionDigits: 0 })} km/jam (prakiraan)`;
    }
    if (!this.wind || document.hidden) return;
    this.medan = medanLayar(this.wind, this.jam, size.x, size.y, SEL_MEDAN, (x, y) => { const ll = map.containerPointToLatLng([x, y]); return [ll.lng, ll.lat]; });
    const n = jumlahPartikel(size.x, size.y);
    this.partikel = Array.from({ length: n }, () => ({ x: Math.random() * size.x, y: Math.random() * size.y, umur: Math.floor(Math.random() * 100) }));
    g.lineCap = 'round';
    g.strokeStyle = this.gelap ? '#7dd3fc' : '#0369a1';
    if (this.diam) { this.goresDiam(g, size.x, size.y); return; }
    this.terakhir = 0;
    const bingkai = (t: number) => {
      this.raf = requestAnimationFrame(bingkai);
      if (t - this.terakhir < 1000 / FPS) return;
      this.terakhir = t;
      this.langkah(g, size.x, size.y);
    };
    this.raf = requestAnimationFrame(bingkai);
  }
  /** One frame: fade the trails, then draw every particle's next segment as one path. */
  private langkah(g: CanvasRenderingContext2D, w: number, h: number) {
    const m = this.medan;
    if (!m) return;
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = 'rgba(0,0,0,0.93)'; // trails fade over about 15 frames
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 0.55;
    g.lineWidth = 1.1;
    g.beginPath();
    for (const p of this.partikel) {
      const s = gerakPartikel(p, m, w, h, Math.random);
      if (s) { g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); }
    }
    g.stroke();
    g.globalAlpha = 1;
  }
  /** prefers-reduced-motion: each particle drawn once as a short still streak along the wind (no animation). */
  private goresDiam(g: CanvasRenderingContext2D, w: number, h: number) {
    const m = this.medan;
    if (!m) return;
    g.globalAlpha = 0.6;
    g.lineWidth = 1.2;
    g.beginPath();
    for (const p of this.partikel.slice(0, Math.round(this.partikel.length / 3))) {
      p.umur = 0;
      const x0 = p.x, y0 = p.y;
      let ok = false;
      for (let k = 0; k < 8; k++) { const s = gerakPartikel(p, m, w, h, Math.random); if (!s) break; ok = true; }
      if (ok) { g.moveTo(x0, y0); g.lineTo(p.x, p.y); }
    }
    g.stroke();
    g.globalAlpha = 1;
  }
}

export function useAnginPeta(map: L.Map | null, enabled: boolean, gelap: boolean) {
  useEffect(() => {
    if (!map || !enabled) return;
    let batal = false;
    const l = new LapisanAnginPartikel(gelap).addTo(map);
    fetch(`${fieldBase()}/v/nasional/angin.json`).then((r) => (r.ok ? r.json() : null)).then((w: WindFile | null) => {
      if (!batal && w) l.setWind(w);
    }).catch(() => { /* offline: no wind */ });
    return () => { batal = true; l.remove(); };
  }, [map, enabled, gelap]);
}
