import { useEffect } from 'react';
import L from 'leaflet';
import { fieldBase } from '../../lib/field/source';
import { arahMataAngin, gayaGaris, gerakPartikel, goresanDiam, jamTerdekat, jumlahPartikel, medanLayar, pitaLangkah, PITA_KMJ, warnaPita, windAt, type MedanLayar, type Partikel, type WindFile } from '../../lib/nasional/angin';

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
  private teks: HTMLDivElement | null = null;
  private diamKet: HTMLDivElement | null = null;
  private wind: WindFile | null = null;
  private jam = 0;
  private medan: MedanLayar | null = null;
  private partikel: Partikel[] = [];
  private raf = 0;
  private terakhir = 0;
  private gelap: boolean;
  /** M-D74: over satellite imagery or in dark mode the bright palette */
  private terang: boolean;
  private diam: boolean;
  constructor(gelap: boolean, satelit = false) {
    super();
    this.gelap = gelap;
    this.terang = gelap || satelit;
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
    this.teks = L.DomUtil.create('div', '', this.label);
    this.diamKet = L.DomUtil.create('div', '', this.label);
    this.diamKet.setAttribute('data-angin-diam', '');
    this.diamKet.textContent = 'Gambar diam: efek animasi di perangkat ini dimatikan';
    Object.assign(this.diamKet.style, { fontSize: '10px', fontWeight: '500', textAlign: 'center', display: 'none' });
    // M-D74: a one-line key of the particle colours (calm to strong, km/h)
    const kunci = L.DomUtil.create('div', '', this.label);
    kunci.setAttribute('data-angin-kunci', '');
    Object.assign(kunci.style, { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px', marginTop: '2px', fontSize: '10px', fontWeight: '500' });
    const warna = warnaPita(this.terang);
    const lbl = ['<5', '', '', '', `${PITA_KMJ[PITA_KMJ.length - 1]}+ km/jam`];
    warna.forEach((w, i) => {
      if (i === 0) L.DomUtil.create('span', '', kunci).textContent = lbl[0];
      const b = L.DomUtil.create('span', '', kunci);
      Object.assign(b.style, { width: '14px', height: '4px', borderRadius: '2px', background: w, outline: this.gelap ? 'none' : '0.5px solid rgba(15,23,42,0.25)' });
      if (i === warna.length - 1) L.DomUtil.create('span', '', kunci).textContent = lbl[i];
    });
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
      if (a && this.teks) this.teks.textContent = `Angin dari ${arahMataAngin(a.from)} · ${(a.speed * 3.6).toLocaleString('id-ID', { maximumFractionDigits: 0 })} km/jam (prakiraan)`;
      // M-D251: with reduced motion (Windows animation effects off) the streaks stand still on purpose: say so
      if (this.diamKet) this.diamKet.style.display = a && this.diam ? '' : 'none';
    }
    if (!this.wind || document.hidden) return;
    this.medan = medanLayar(this.wind, this.jam, size.x, size.y, SEL_MEDAN, (x, y) => { const ll = map.containerPointToLatLng([x, y]); return [ll.lng, ll.lat]; });
    const n = jumlahPartikel(size.x, size.y);
    this.partikel = Array.from({ length: n }, () => ({ x: Math.random() * size.x, y: Math.random() * size.y, umur: Math.floor(Math.random() * 100) }));
    g.lineCap = 'round';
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
    // M-D74: one path per speed band, each stroked in its colour (5 strokes a frame)
    const jalur = [new Path2D(), new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    for (const p of this.partikel) {
      const s = gerakPartikel(p, m, w, h, Math.random);
      if (s) { const j = jalur[pitaLangkah(s[2] - s[0], s[3] - s[1])]; j.moveTo(s[0], s[1]); j.lineTo(s[2], s[3]); }
    }
    this.gores(g, jalur);
  }
  private gores(g: CanvasRenderingContext2D, jalur: Path2D[]) {
    const { alpha, lebar } = gayaGaris(this.terang);
    const warna = warnaPita(this.terang);
    g.globalAlpha = alpha;
    g.lineWidth = lebar;
    jalur.forEach((j, i) => { g.strokeStyle = warna[i]; g.stroke(j); });
    g.globalAlpha = 1;
  }
  /** prefers-reduced-motion: each particle drawn once as a short still streak along the wind (no animation). */
  private goresDiam(g: CanvasRenderingContext2D, w: number, h: number) {
    const m = this.medan;
    if (!m) return;
    const jalur = [new Path2D(), new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    for (const p of this.partikel.slice(0, Math.round(this.partikel.length / 3))) {
      // M-D251: the streak ends at the particle's last real step, never at a reseeded spot across the map
      const g8 = goresanDiam(p, m, w, h, Math.random);
      if (g8) { jalur[g8[4]].moveTo(g8[0], g8[1]); jalur[g8[4]].lineTo(g8[2], g8[3]); }
    }
    this.gores(g, jalur);
  }
}

export function useAnginPeta(map: L.Map | null, enabled: boolean, gelap: boolean, satelit = false) {
  useEffect(() => {
    if (!map || !enabled) return;
    let batal = false;
    const l = new LapisanAnginPartikel(gelap, satelit).addTo(map);
    fetch(`${fieldBase()}/v/nasional/angin.json`).then((r) => (r.ok ? r.json() : null)).then((w: WindFile | null) => {
      if (!batal && w) l.setWind(w);
    }).catch(() => { /* offline: no wind */ });
    return () => { batal = true; l.remove(); };
  }, [map, enabled, gelap, satelit]);
}
