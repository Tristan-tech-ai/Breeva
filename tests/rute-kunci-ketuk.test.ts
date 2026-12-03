import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ketukDiterima, onTap, type TapState } from '../src/lib/route/tapFlow';

// T12-120 (Tristan 3 Dec): with a route to Universitas Pakuan on screen, a tap on the map moved its start to the tapped
// point (and a tap outside a road could set a new destination). On Beranda the start comes from the Dari field: a tap
// gives it only while Dari asks for the map, and a route on screen stays put.
const tujuan = { lat: -6.5994, lng: 106.8124, name: 'Universitas Pakuan' };
const adaTujuan: TapState = { start: null, fixed: tujuan };
const tanpaTujuan: TapState = { start: null, fixed: null };

describe('which map taps the route layer takes (T12-120)', () => {
  it('Beranda with a start from Dari (place or Lokasiku): no tap moves the route', () => {
    expect(ketukDiterima(adaTujuan, { ketukAsal: false, kunci: true, adaRute: false })).toBe(false);
    expect(ketukDiterima(adaTujuan, { ketukAsal: false, kunci: true, adaRute: true })).toBe(false);
  });

  it('Beranda with Pilih di peta or no GPS: the first tap is the start, then the route is locked', () => {
    expect(ketukDiterima(adaTujuan, { ketukAsal: true, kunci: true, adaRute: false })).toBe(true);
    expect(ketukDiterima(adaTujuan, { ketukAsal: true, kunci: true, adaRute: true })).toBe(false);
  });

  it('other maps keep tapping a new start towards the destination (Jelajah, school route)', () => {
    expect(ketukDiterima(adaTujuan, { ketukAsal: true, kunci: false, adaRute: true })).toBe(true);
  });

  it('without a fixed destination both taps are taken (start, then destination), whatever the page says', () => {
    expect(ketukDiterima(tanpaTujuan, { ketukAsal: false, kunci: true, adaRute: true })).toBe(true);
    const r = onTap(tanpaTujuan, { lat: -6.6, lng: 106.8 });
    expect(ketukDiterima(r.state, { ketukAsal: false, kunci: true, adaRute: true })).toBe(true);
  });
});

describe('the layer, the map and Beranda are wired to the rule (T12-120)', () => {
  const layer = readFileSync('src/components/map/WalkRouteLayer.ts', 'utf8');
  const peta = readFileSync('src/components/map/LeafletMap.tsx', 'utf8');
  const beranda = readFileSync('src/pages/HomePage.tsx', 'utf8');

  it('a user tap goes through the rule; a start from Dari, Lokasiku or a link does not', () => {
    expect(layer).toMatch(/const tapAt = \(ll: L\.LatLng\): boolean => \{\n\s+if \(!busy && !ketukDiterima\(tap, \{ ketukAsal: ketukAsalRef\.current, kunci: kunciRef\.current, adaRute: sudahRute \}\)\) return false;\n\s+return pasang\(ll\);/);
    const startAt = layer.slice(layer.indexOf('const startAt ='), layer.indexOf('const setDest ='));
    expect(startAt).toMatch(/pasang\(ll\);/);
    expect(startAt).not.toMatch(/tapAt\(/);
    expect(layer).toMatch(/pasang\(a\); pasang\(b\);/);
  });

  it('the lock starts with a route to the destination and ends with a new destination or a failed route', () => {
    expect(layer).toMatch(/const compute = \(from: L\.LatLng, to: L\.LatLng\) => \{\n\s+if \(fixed\) sudahRute = true;/);
    expect(layer.slice(layer.indexOf('const setDest ='), layer.indexOf('const rerun ='))).toMatch(/sudahRute = false;/);
    expect(layer.match(/sudahRute = false/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it('a locked route says where a new start comes from instead of asking for a tap', () => {
    expect(layer).toMatch(/kunciRef\.current \? 'Ganti titik berangkat lewat kolom Dari\.'/);
    expect(layer.match(/const again = lagi\(\);/g)?.length).toBe(2);
  });

  it('with a locked route a tap on the map does not set a new destination (a road still opens its card)', () => {
    const klik = peta.slice(peta.indexOf('click(e) {'), peta.indexOf('dragstart()'));
    expect(klik.indexOf('__fieldTap')).toBeLessThan(klik.indexOf('walkTap?.terkunci?.()'));
    expect(klik.indexOf('walkTap?.terkunci?.()')).toBeLessThan(klik.indexOf('setDestination('));
  });

  it('only Beranda locks the route; taps give the start only while Dari has none', () => {
    expect(beranda).toMatch(/routeKetukAsal=\{!routeStart\}\n\s+routeKunci\n/);
    expect(peta).toMatch(/routeKetukAsal = true,\n\s+routeKunci = false,/);
    for (const p of ['src/pages/ExploreMapPage.tsx', 'src/pages/CityAirPage.tsx']) {
      expect(readFileSync(p, 'utf8')).not.toMatch(/routeKunci/);
    }
  });
});
