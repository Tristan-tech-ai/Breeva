import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deviceRouteAsRoute, deviceRouteStart, fieldRegionOf, routeModeFor, transportFor } from '../src/lib/route/appRoute';

const denpasar = { lat: -8.6705, lng: 115.2126 }, kuta = { lat: -8.7177, lng: 115.1707 };
const bogor = { lat: -6.595, lng: 106.797 }, jakarta = { lat: -6.2088, lng: 106.8456 };

describe('in-app map on the on-device engine (F1-18)', () => {
  it('destinations route on the device only inside a field region', () => {
    expect(fieldRegionOf(denpasar)?.name).toBe('badung_denpasar');
    expect(fieldRegionOf(bogor)?.name).toBe('kota_bogor');
    expect(fieldRegionOf(jakarta)).toBeNull();
    expect(fieldRegionOf(null)).toBeNull();
    expect(fieldRegionOf({ lat: NaN, lng: 115.2 })).toBeNull();
  });

  it('the GPS position starts the route when it lies in the destination region, else the user taps', () => {
    expect(deviceRouteStart(kuta, denpasar)).toEqual(kuta);
    expect(deviceRouteStart(bogor, denpasar)).toBeNull(); // other region
    expect(deviceRouteStart(jakarta, denpasar)).toBeNull(); // outside every region
    expect(deviceRouteStart(null, denpasar)).toBeNull(); // no GPS
    expect(deviceRouteStart(kuta, jakarta)).toBeNull(); // destination outside: no device route at all
  });

  it('only walking and motorbike have device graphs', () => {
    expect(routeModeFor('motorcycle')).toBe('motor');
    expect(routeModeFor('walking')).toBe('walk');
    expect(routeModeFor('car')).toBe('walk');
    expect(transportFor('motor')).toBe('motorcycle');
    expect(transportFor('walk')).toBe('walking');
  });

  it('the chosen device route becomes the app Route that walk tracking follows', () => {
    const r = deviceRouteAsRoute(
      { lengthM: 1234.4, timeS: 905.6, pm25Mean: 21.3, no2Mean: 30, coords: [[115.2126, -8.6705], [115.215, -8.672]], w: 0 },
      { id: 'r1', userId: 'guest', cleanest: true, avgAqi: 70, points: 15, now: new Date('2026-11-16T00:00:00Z') },
    );
    expect(r.waypoints).toEqual([{ lat: -8.6705, lng: 115.2126 }, { lat: -8.672, lng: 115.215 }]);
    expect(r).toMatchObject({
      id: 'r1', user_id: 'guest', distance_meters: 1234, duration_seconds: 906, avg_aqi: 70, eco_points_earned: 15,
      route_type: 'eco', start_point: { lat: -8.6705, lng: 115.2126 }, end_point: { lat: -8.672, lng: 115.215 },
    });
    // M-D16: directions in Indonesian from the line (a straight line: walk on, then arrive)
    expect(r.instructions.map((i) => i.text)).toEqual(['Jalan lurus', 'Sampai di tujuan']);
  });

  it('a roundabout stretch from the worker reaches the directions (M-D23)', () => {
    // straight north 200 m, half way round a 20 m circle clockwise, then north again
    const LAT = -6.6, LNG = 106.8, k = 111320 * Math.cos((LAT * Math.PI) / 180);
    const c: Array<[number, number]> = [];
    for (let y = -200; y <= -20; y += 20) c.push([LNG, LAT + y / 110574]);
    const masuk = c.length - 1;
    for (let a = 1; a <= 12; a++) { const t = -Math.PI / 2 - (a * Math.PI) / 12; c.push([LNG + (20 * Math.cos(t)) / k, LAT + (20 * Math.sin(t)) / 110574]); }
    const keluar = c.length - 1;
    for (let y = 40; y <= 200; y += 20) c.push([LNG, LAT + y / 110574]);
    const r = deviceRouteAsRoute(
      { lengthM: 560, timeS: 90, pm25Mean: 20, no2Mean: 30, coords: c, w: 0, jalan: [[0, 'Jalan Pajajaran'], [masuk, '', 2], [keluar, 'Jalan Otista']] },
      { id: 'r2', userId: 'guest', cleanest: false, avgAqi: 70, points: 5 },
    );
    expect(r.instructions.map((i) => i.text)).toEqual(['Jalan lurus di Jalan Pajajaran', 'Di bundaran, ambil keluar ke-2 ke Jalan Otista', 'Sampai di tujuan']);
  });

  it('home: road colours by traffic by default, and routing in field regions does not call the server', () => {
    const home = readFileSync('src/pages/HomePage.tsx', 'utf8');
    // M-F117: the default lives in lib/setelanPeta.ts (kept choices are read over it)
    expect(home).toMatch(/useState<RoadDisplayMode>\(setelanAwal\.mode\)/);
    expect(readFileSync('src/lib/setelanPeta.ts', 'utf8')).toMatch(/mode: 'traffic'/);
    expect(home).toMatch(/walkRouting=\{deviceRouting\}/);
    expect(home).toMatch(/routeStart=\{routeStart\}/);
  });
});

describe('"Pakai lokasiku" starts the route on /peta (F3-14)', async () => {
  const { locationStart } = await import('../src/lib/route/appRoute');
  it('uses the position when it is in the school region, and says why when it cannot', () => {
    expect(locationStart(bogor, { lat: -6.59733, lng: 106.79335 }).start).toEqual(bogor);
    expect(locationStart(bogor, { lat: -6.59733, lng: 106.79335 }).note).toMatch(/Berangkat dari lokasimu/);
    expect(locationStart(jakarta, { lat: -6.59733, lng: 106.79335 })).toEqual({ start: null, note: expect.stringMatching(/km dari tujuan .*batas rute di ponsel \(0 km\)/) });
    expect(locationStart(bogor, null)).toEqual({ start: null, note: expect.stringMatching(/setelah tujuan dipilih/) });
    expect(locationStart(null, denpasar, 'User denied Geolocation')).toEqual({ start: null, note: expect.stringMatching(/izin ditolak/) });
    expect(locationStart(null, denpasar)).toEqual({ start: null, note: null });
  });
  // M-F135 (Tristan's screenshot 1 Des, Tabanan): outside the pilots the position starts the route like on Beranda
  it('outside the pilots the position starts within the mode limit, and says the distance when too far', () => {
    const rumah = { lat: -8.5405, lng: 115.1240 }, titik = { lat: -8.5290, lng: 115.1265 };
    expect(locationStart(rumah, titik, null, 25)).toEqual({ start: rumah, note: expect.stringMatching(/Berangkat dari lokasimu/) });
    const jauh = locationStart(rumah, { lat: -8.20, lng: 115.12 }, null, 25);
    expect(jauh.start).toBeNull();
    expect(jauh.note).toMatch(/^Lokasimu 38 km dari tujuan .*\(25 km\)\. Ketuk titik berangkat di peta\.$/);
    expect(jauh.note).not.toMatch(/sekolah/);
  });
});

describe('Beranda starts from the GPS position also outside the destination region (M-F10)', async () => {
  const { routeStartFromGps } = await import('../src/lib/route/appRoute');
  const tabanan = { lat: -8.54, lng: 115.125 }, kuta = { lat: -8.718, lng: 115.169 };
  it('a position 20 km from a Kuta destination starts the walk (national reach 25 km), not 40 km away', () => {
    expect(routeStartFromGps(tabanan, kuta, 25)).toEqual(tabanan);
    expect(routeStartFromGps(tabanan, kuta, 6)).toBeNull();
    expect(routeStartFromGps({ lat: -8.54 + 0.36, lng: 115.125 }, kuta, 25)).toBeNull();
  });
  it('inside the destination region the position always starts, and no position means a tap', () => {
    expect(routeStartFromGps({ lat: -8.6705, lng: 115.2126 }, kuta, 0)).toEqual({ lat: -8.6705, lng: 115.2126 });
    expect(routeStartFromGps(null, kuta, 25)).toBeNull();
  });
});

// M-F136: on /peta, a chosen destination without a position names the "Pakai lokasiku" button
describe('/peta names the location button while waiting for a start (M-F136)', async () => {
  const { readFileSync } = await import('node:fs');
  it('shows the hint only before the position is used', () => {
    const src = readFileSync('src/pages/ExploreMapPage.tsx', 'utf8');
    expect(src).toMatch(/\{!located && schoolDest && <p[^>]*data-ajak-lokasi>Atau tekan "Pakai lokasiku" di peta/);
  });
});
