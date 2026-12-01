/// <reference lib="webworker" />
/**
 * Routing off the main thread. Messages:
 *   { id, type: 'init', base, region: { name, geometry } }  loads graph + field (Cache API, so it also works offline)
 *   { id, type: 'route', from: {lat, lng}, to: {lat, lng}, mode?, departLocal? } walking routes by time and vehicle
 *     exhaust (the fastest, and the least exhaust within the time budget, router.ts withinBudget; exposure = the exhaust
 *     of the field roads, the number the map colours), or motor routes with the zona napas and, when the departure (local "HH:MM", default now)
 *     falls in school hours, the school zone; a departure later than now uses the exhaust forecast of that hour
 *     (BXF1, src/lib/field/forecast.ts) and a departure now also reports the next hours of the cleanest route, in a
 *     second reply { id, type: 'soon', ok: true, soon } sent after the routes (the route reply says soonPending)
 * Replies { id, ok: true, ... } or { id, ok: false, error }.
 */
import { sameRoute } from '../lib/route/sameRoute';
import { decodeShapes } from '../lib/route/shapeCodec';
import { WalkGraph } from '../lib/route/walkGraph';
import { NodeIndex, route, type RouteResult } from '../lib/route/router';
import { motorAllowedClass, motorNode, motorRoute } from '../lib/route/cost';
import { tanpaRuteTaatText } from '../lib/route/summary';
import { localTimeToMs, motorRouteAt, schoolEdges, type SchoolFile, type SchoolZone } from '../lib/route/schoolZone';
import { HargaIndex } from '../lib/field/harga';
import { cachedBytes, type DownloadMeter } from '../lib/route/assets';
import { loadRegionFiles } from '../lib/route/regionFiles';
import { progressCounter } from '../lib/route/loadProgress';
import { decodeCell } from '../lib/field/cells';
import { decodeExhaust, pickForecast, SOON_HOURS, type ForecastEntry } from '../lib/field/forecast';
import { edgeExhaust, forecastPrefetchUrl, meanAlong, no2AtHour, startThenWait, type SoonHour } from '../lib/route/departForecast';
import { fieldMedian } from '../lib/route/fieldMedian';
import { exhaustRef, walkExhaust, walkRoutes } from '../lib/route/walkExhaust';
import { bacaSatuArah, urlSatuArah } from '../lib/route/satuArah';
import { ruasSepanjang, type NamaJalanFile, type RuasJalan } from '../lib/route/namaJalan';

let graph: WalkGraph | null = null;
let index: NodeIndex | null = null;
let no2: Float64Array | null = null;
let pm25: Float64Array | null = null;
let exhaust: Float64Array | null = null;
let harga: Float64Array | null = null;
let run = '';
let schoolFile: SchoolFile | null = null;
let schools: SchoolZone | null = null;
let fieldRoot = '';
/** Resolves once the edge shapes are attached to the graph, or failed (F1-56: the core graph routes without them). */
let shapesReady: Promise<void> = Promise.resolve();
/** M-F120: edges against one-way roads, closed to motors (null: no file for this region, as before) */
let satuArah: Uint8Array | null = null;
let forecasts: ForecastEntry[] = [];
/** M-D22: street name of every edge (index into namaJalan; 0 = none), loaded after the shapes; null until then */
let namaEdge: Uint32Array | null = null;
/** M-D23: 1 for an edge on a roundabout (OSM junction=roundabout|circular) */
let bundarEdge: Uint8Array | null = null;
let namaJalan: string[] = [];
let runLocalHour = -1;
const forecastEdges = new Map<string, Promise<Float64Array>>();
/** NO2 of each forecast hour, kept with the hour's exhaust so its median is also computed once (F3-21). */
const forecastNo2 = new Map<string, { x: Float64Array; no2: Float64Array }>();

async function init(base: string, region: { name: string; geometry: string }, meter?: DownloadMeter, departLocal?: string | null) {
  // every file requested at once (F1-53); the Cache API keeps them for offline use; bytes counted for the card (X-W4)
  const files = await loadRegionFiles(base, region, (url, o) => cachedBytes(url, { ...o, meter }), (m) => {
    // F1-64: the departure hour's forecast comes down beside the graph, not after it
    const url = forecastPrefetchUrl(base, region.name, m, departLocal);
    if (url) cachedBytes(url, { cacheFirst: true }).catch(() => undefined);
  });
  const g = new WalkGraph(files.graph);
  const manifest = files.manifest;
  const cells = new Map<number, ReturnType<typeof decodeCell>>();
  for (const [c, b] of files.cells) cells.set(c, decodeCell(b));
  let hi: HargaIndex | null = null;
  try { hi = files.harga ? new HargaIndex(files.harga) : null; } catch { hi = null; }
  const n = new Float64Array(g.m).fill(Number.NaN), p = new Float64Array(g.m).fill(Number.NaN), h = new Float64Array(g.m).fill(Number.NaN);
  const x = new Float64Array(g.m).fill(Number.NaN);
  for (let e = 0; e < g.m; e++) {
    const r = g.road(e);
    if (!r) continue;
    const v = cells.get(r.c)?.[r.i];
    if (v) { n[e] = v.no2; p[e] = v.pm25; x[e] = v.no2_delta; }
    const hv = hi?.value(r.c, r.i);
    if (hv != null) h[e] = hv;
  }
  let sf: SchoolFile | null = null;
  try { sf = files.schools ? JSON.parse(new TextDecoder().decode(files.schools)) as SchoolFile : null; } catch { sf = null; }
  // the shapes only after everything a walking route needs, so they do not share the link with it
  satuArah = null;
  const satuArahSiap = cachedBytes(urlSatuArah(files.shapesUrl), { cacheFirst: true })
    .then((b) => { satuArah = bacaSatuArah(b, g.m); }, () => { satuArah = null; });
  shapesReady = Promise.all([
    cachedBytes(files.shapesUrl, { cacheFirst: true }).then((b) => g.attachShapes(decodeShapes(b, g)), (e) => console.warn('[route] shapes', e)),
    satuArahSiap,
  ]).then(() => undefined);
  // M-D22: street names for the directions (loaded with the core files); a route without them still has its turns
  namaEdge = null; namaJalan = []; bundarEdge = null;
  try {
    if (files.nama) {
      const f = JSON.parse(new TextDecoder().decode(files.nama)) as NamaJalanFile;
      const arr = new Uint32Array(g.m);
      for (let e = 0; e < g.m; e++) { const r = g.road(e); if (r) arr[e] = f.sel[String(r.c)]?.[r.i] ?? 0; }
      namaEdge = arr; namaJalan = f.nama;
      if (f.bundar) {
        const set = new Map(Object.entries(f.bundar).map(([c, ii]) => [Number(c), new Set(ii)]));
        const b = new Uint8Array(g.m);
        for (let e = 0; e < g.m; e++) { const r = g.road(e); if (r && set.get(r.c)?.has(r.i)) b[e] = 1; }
        bundarEdge = b;
      }
    }
  } catch { namaEdge = null; }
  graph = g; index = new NodeIndex(g); no2 = n; pm25 = p; exhaust = x; harga = hi ? h : null; run = manifest.run;
  fieldMedian(n); exhaustRef(x); // computed while loading, so the first route does not pay for it
  schoolFile = sf; schools = null;
  fieldRoot = `${base}/v/${region.name}/${manifest.run}`;
  forecasts = Array.isArray(manifest.forecast_runs) ? manifest.forecast_runs : [];
  runLocalHour = manifest.valid_hour_local ?? -1;
  forecastEdges.clear();
  forecastNo2.clear();
  return { nodes: g.n, edges: g.m, run, harga: !!hi, schools: sf?.points.length ?? 0, forecasts: forecasts.length };
}


/** School of every edge, computed on the first motor route (a few hundred ms) so walking stays fast to start. */
function schoolZone(g: WalkGraph): SchoolZone | null {
  if (!schoolFile) return null;
  if (!schools) schools = { file: schoolFile, edgeSchool: schoolEdges(g, schoolFile.points, schoolFile.radius_m) };
  return schools;
}

/** Exhaust per edge of one forecast hour, loaded once per run (Cache API, so it also works offline). */
function exhaustOf(entry: ForecastEntry): Promise<Float64Array> {
  let p = forecastEdges.get(entry.key);
  if (!p) {
    const g = graph!;
    p = cachedBytes(`${fieldRoot}/${entry.key}`, { cacheFirst: true }).then((b) => edgeExhaust(g, decodeExhaust(b)));
    p.catch(() => forecastEdges.delete(entry.key));
    forecastEdges.set(entry.key, p);
  }
  return p;
}

function routeBetween(from: { lat: number; lng: number }, to: { lat: number; lng: number }, mode: 'walk' | 'motor', at: number,
  field?: { no2: Float64Array; exhaust: Float64Array; hour: number }) {
  if (!graph || !index || !no2 || !pm25) throw new Error('router not initialised');
  const g = graph;
  const keep = mode === 'motor' ? (u: number) => motorNode(g, u) : undefined;
  const s = index.nearest(from.lat, from.lng, 500, keep), t = index.nearest(to.lat, to.lng, 500, keep);
  if (s < 0 || t < 0) throw new Error('titik di luar jaringan jalan wilayah ini');
  const nArr = field?.no2 ?? no2, pArr = pm25, hArr = harga, xArr = field?.exhaust ?? exhaust;
  // exhaust breathed on an edge: for a walker an edge without a field road counts as the median road, in the search and
  // in the card's dose alike (walkExhaust.ts); motor cards keep 0 there, as before
  const walkX = mode !== 'motor' && xArr ? walkExhaust(xArr) : null;
  const xOf = (e: number) => (walkX ? walkX(e) : xArr && Number.isFinite(xArr[e]) ? xArr[e] : 0);
  let routes: Array<RouteResult & { kind?: 'dua-angka' | 'darurat'; school?: 'off' | 'kept' | 'lifted-near-ends';
    schoolCost?: { extraM: number; extraS: number; changed: boolean }; sameAsFastest?: boolean; melawanArahM?: number }>;
  if (mode === 'motor') {
    const inp = { no2: nArr, harga: hArr ?? undefined, satuArah };
    const zone = schoolZone(g);
    const two = motorRouteAt(route, g, 'motor', s, t, inp, zone, at);
    const emer = motorRouteAt(route, g, 'motor', s, t, inp, zone, at, true);
    if (!two || !emer) {
      // M-F139: no route keeps to the one-way roads: say how many metres any route would ride against them (not shown)
      const lawan = motorRoute(route, g, 'motor', s, t, inp, true, true);
      if (lawan && lawan.melawanArahM > 0) throw new Error(tanpaRuteTaatText(lawan.melawanArahM));
      throw new Error('tidak ada rute kendaraan yang menghormati zona napas');
    }
    // while the zone is on, the same two searches without it say what the zone costs (F3-09)
    const costOf = (withZone: RouteResult, emergency: boolean) => {
      const free = motorRouteAt(route, g, 'motor', s, t, inp, null, at, emergency);
      if (!free) return undefined;
      return { extraM: withZone.lengthM - free.route.lengthM, extraS: withZone.timeS - free.route.timeS,
        changed: withZone.edges.join(',') !== free.route.edges.join(',') };
    };
    const zoneOn = two.school !== 'off';
    const twoCost = zoneOn ? costOf(two.route, false) : undefined;
    // fastest (emergency) first, like the walking list; the same route twice is shown once, and the card says so (F1-58)
    routes = sameRoute(emer.route, two.route)
      ? [{ ...two.route, kind: 'dua-angka', school: two.school, schoolCost: twoCost, sameAsFastest: true, melawanArahM: two.melawanArahM }]
      : [{ ...emer.route, kind: 'darurat', school: emer.school, schoolCost: emer.school !== 'off' ? costOf(emer.route, true) : undefined,
        melawanArahM: emer.melawanArahM },
        { ...two.route, kind: 'dua-angka', school: two.school, schoolCost: twoCost, melawanArahM: two.melawanArahM }];
  } else {
    // T7 (27 Nov): the walker's exposure is the vehicle exhaust of the road, the number the map colours and the card
    // compares. It was total NO2 (background + exhaust, stored in whole ug/m3): a lane and a busier street differed by
    // 10-20 %, so the route called cleanest kept to the street. Edges without a field road (paths) count as the median.
    if (!xArr) throw new Error('router not initialised');
    routes = walkRoutes(g, s, t, xArr);
  }
  const raw = routes;
  const out = routes.map((r) => {
    let pmDose = 0, no2Dose = 0, hDose = 0, xDose = 0, tSum = 0;
    const coords: Array<[number, number]> = [];
    r.edges.forEach((e) => {
      const tS = (g.lenDm[e] / 10) * (r.timeS / Math.max(1, r.lengthM)); // time share of the edge (route's own speeds)
      tSum += tS;
      pmDose += (Number.isFinite(pArr[e]) ? pArr[e] : 0) * tS;
      no2Dose += (Number.isFinite(nArr[e]) ? nArr[e] : 0) * tS;
      xDose += xOf(e) * tS;
      hDose += (hArr && Number.isFinite(hArr[e]) ? hArr[e] : 1) * tS;
    });
    coords.push(...coordsOf(g, r));
    const jalan = jalanSepanjang(r, mode);
    // mean concentration along the route (ug/m3), the honest number to compare routes by
    const o = { lengthM: Math.round(r.lengthM), timeS: Math.round(r.timeS), pm25Mean: pmDose / tSum, no2Mean: no2Dose / tSum, exhMean: xDose / tSum, coords, w: r.w,
      forecastHour: field ? field.hour : null, ...(jalan ? { jalan } : {}) };
    return mode === 'motor' ? { ...o, kind: r.kind, hargaMean: hDose / tSum, school: r.school, schoolCost: r.schoolCost,
      ...(r.sameAsFastest ? { sameAsFastest: true } : {}), ...(r.melawanArahM ? { melawanArahM: r.melawanArahM } : {}) } : o;
  });
  return { routes: out, raw };
}

/**
 * M-D22: where the street name changes along a route, as [index of the first coordinate of that stretch, name] ('' = no
 * name). Uses the same edge order as coordsOf, whose edges share their joining point (index of edge k = sum of the earlier
 * edges' point counts minus one each).
 */
function jalanSepanjang(r: { edges: number[]; nodes: number[] }, mode: 'walk' | 'motor'): RuasJalan[] | null {
  const g = graph;
  if (!namaEdge || !g) return null;
  // M-D23: an exit on a roundabout is a road the traveller may take: a motor never one closed to it or against a one-way;
  // a walker any road but a footpath beside it
  const boleh = mode === 'motor'
    ? (e: number) => motorAllowedClass(g, e) && satuArah?.[e] !== 1
    : (e: number) => !g.isFootway(e) && !g.isSteps(e);
  return ruasSepanjang(r.edges, r.nodes, { off: g.off, target: g.target, titik: (e, u) => g.edgeCoords(e, u).length }, namaEdge, namaJalan, bundarEdge, boleh);
}

/** Polyline of a route: its edges' shapes, or straight lines between nodes while the shapes are not there yet. */
function coordsOf(g: WalkGraph, r: { edges: number[]; nodes: number[] }): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  r.edges.forEach((e, k) => {
    const pts = g.edgeCoords(e, r.nodes[k]);
    out.push(...(k === 0 ? pts : pts.slice(1)));
  });
  return out;
}

/** Route request: the field of the departure hour, the routes, and for a departure now the next hours of the last route. */
async function routeAt(from: { lat: number; lng: number }, to: { lat: number; lng: number }, mode: 'walk' | 'motor', departLocal: string | null | undefined) {
  const entry = pickForecast(forecasts, departLocal, runLocalHour);
  // the school zone is found from the edge shapes: a motor route waits for them (a walking route does not); the
  // departure hour's forecast file comes down meanwhile (F1-64)
  const x = await startThenWait(entry && no2 && exhaust ? () => exhaustOf(entry) : null, mode === 'motor' ? shapesReady : Promise.resolve());
  const at = schoolFile ? localTimeToMs(departLocal, schoolFile.tz, Date.now()) : Date.now();
  let field: { no2: Float64Array; exhaust: Float64Array; hour: number } | undefined;
  // forecast file unavailable: the run's own hour, labelled as such by forecastHour null
  if (entry && no2 && exhaust && x) {
    let f = forecastNo2.get(entry.key);
    if (!f || f.x !== x) { f = { x, no2: no2AtHour(no2, exhaust, x) }; forecastNo2.set(entry.key, f); }
    field = { no2: f.no2, exhaust: x, hour: entry.local_hour };
  }
  const { routes, raw } = routeBetween(from, to, mode, at, field);
  // a departure now: the next hours of the cleanest route are worked out after the routes are sent (F3-18), because
  // loading the forecast files is the slow part of a first route on a slow phone
  const soonHours = forecasts.filter((f) => f.ahead <= SOON_HOURS);
  let soonPlan: (() => Promise<SoonHour[]>) | null = null;
  if (!field && routes.length && graph && soonHours.length) {
    const last = raw[raw.length - 1], g = graph;
    soonPlan = async () => {
      const soon: SoonHour[] = [];
      for (const e of soonHours) {
        try {
          const xh = await exhaustOf(e);
          soon.push({ local_hour: e.local_hour, ahead: e.ahead, exhMean: meanAlong(g, last.edges, last.timeS, last.lengthM, xh, mode === 'motor' ? 0 : exhaustRef(xh)) });
        } catch { /* skip that hour */ }
      }
      return soon;
    };
  }
  return { routes, soonPlan, raw };
}

self.onmessage = async (ev: MessageEvent) => {
  const { id, type } = ev.data ?? {};
  try {
    if (type === 'init') {
      const meter = progressCounter((bytes) => self.postMessage({ id, type: 'progress', bytes }));
      self.postMessage({ id, ok: true, ...(await init(ev.data.base, ev.data.region, meter, ev.data.departLocal)) });
    }
    else if (type === 'route') {
      const t0 = performance.now();
      const { routes, soonPlan, raw } = await routeAt(ev.data.from, ev.data.to, ev.data.mode === 'motor' ? 'motor' : 'walk', ev.data.departLocal);
      const g = graph!;
      const shapesPending = !g.hasShapes && routes.length > 0;
      self.postMessage({ id, ok: true, routes, ms: performance.now() - t0, run, soonPending: !!soonPlan, shapesPending });
      if (shapesPending) {
        // the routes were drawn through their nodes: their real shapes follow as another reply with the same id
        void shapesReady.then(() => self.postMessage(g.hasShapes ? { id, type: 'shapes', ok: true, coords: raw.map((r) => coordsOf(g, r)), jalan: raw.map((r) => jalanSepanjang(r, ev.data.mode === 'motor' ? 'motor' : 'walk')) } : { id, type: 'shapes', ok: false }));
      }
      if (soonPlan) {
        // second reply with the same id: the leave-later hint for the last route
        const soon = await soonPlan().catch(() => [] as SoonHour[]);
        self.postMessage({ id, type: 'soon', ok: true, soon });
      }
    } else throw new Error(`unknown message ${type}`);
  } catch (e) {
    self.postMessage({ id, ok: false, error: (e as Error).message });
  }
};
