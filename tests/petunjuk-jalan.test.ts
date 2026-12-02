import { describe, expect, it } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { langkahNavigasi, meterKumulatif } from '../src/lib/route/petunjukJalan';
import TurnByTurn from '../src/components/map/TurnByTurn';
import type { RouteInstruction } from '../src/types';

// M-D118 (moving-GPS test 2 Dec): the card must show the next turn ahead and count the distance down to it.
// A line of 11 waypoints about 99 m apart (east along -6,6), a right turn at waypoint 3, a left turn at 7, arrival at 10.
const wp = Array.from({ length: 11 }, (_, i) => ({ lat: -6.6, lng: 106.8 + i * 0.0009 }));
const ins = (text: string, waypoint_index: number, distance: number, type: number): RouteInstruction => ({ text, distance, duration: 0, type, waypoint_index });
const petunjuk = [ins('Jalan lurus', 0, 298, 6), ins('Belok kanan', 3, 398, 1), ins('Belok kiri', 7, 298, 0), ins('Sampai di tujuan', 10, 0, 11)];
const seg = meterKumulatif(wp)[1];

describe('turn card counts down to the next turn (M-D118)', () => {
  it('at the start: the first turn ahead, 3 segments away; then the turn after it', () => {
    const l = langkahNavigasi(petunjuk, wp, wp[0])!;
    expect(seg).toBeGreaterThan(95);
    expect(seg).toBeLessThan(103);
    expect(l.indeks).toBe(0);
    expect(l.berikut?.text).toBe('Belok kanan');
    expect(l.sisaM).toBeCloseTo(3 * seg, 0);
    expect(l.lalu?.text).toBe('Belok kiri');
    expect(l.laluM).toBeCloseTo(4 * seg, 0);
  });

  it('the distance falls as the traveller moves towards the turn', () => {
    const a = langkahNavigasi(petunjuk, wp, wp[1])!.sisaM;
    const p = { lat: -6.6, lng: wp[2].lng + 0.00001 };
    const b = langkahNavigasi(petunjuk, wp, p)!.sisaM;
    expect(a).toBeCloseTo(2 * seg, 0);
    expect(b).toBeLessThan(a);
    expect(Math.abs(b - (seg - meterKumulatif([wp[2], p])[1]))).toBeLessThan(0.3);
  });

  it('between two far vertices the distance still counts down (projection on the segment, not the nearest vertex)', () => {
    // one straight 600 m segment, then the turn: walking 6 m at a time must lower the distance every step
    const jauh = [{ lat: -6.6, lng: 106.8 }, { lat: -6.6, lng: 106.8 + 600 / 110500 }, { lat: -6.6 + 0.001, lng: 106.8 + 600 / 110500 }];
    const pj = [ins('Jalan lurus', 0, 600, 6), ins('Belok kiri', 1, 111, 0), ins('Sampai di tujuan', 2, 0, 11)];
    const d = [0, 6, 12, 18, 24].map((m) => langkahNavigasi(pj, jauh, { lat: -6.6, lng: 106.8 + m / 110500 })!.sisaM);
    for (let i = 1; i < d.length; i++) expect(d[i]).toBeLessThan(d[i - 1] - 4);
    expect(langkahNavigasi(pj, jauh, { lat: -6.6, lng: 106.8 + 300 / 110500 })!.berikut?.text).toBe('Belok kiri');
  });

  it('past a turn the card moves on to the next one; on the last leg it is the arrival; at the end nothing is ahead', () => {
    const t = langkahNavigasi(petunjuk, wp, wp[3])!;
    expect([t.indeks, t.berikut?.text, Math.round(t.sisaM / seg)]).toEqual([1, 'Belok kiri', 4]);
    expect(t.lalu?.text).toBe('Sampai di tujuan');
    const akhir = langkahNavigasi(petunjuk, wp, wp[9])!;
    expect([akhir.berikut?.text, Math.round(akhir.sisaM / seg), akhir.lalu]).toEqual(['Sampai di tujuan', 1, null]);
    const tiba = langkahNavigasi(petunjuk, wp, wp[10])!;
    expect([tiba.indeks, tiba.berikut, tiba.sisaM]).toEqual([3, null, 0]);
  });

  it('without a position the first turn is ahead; with no instructions there is nothing', () => {
    expect(langkahNavigasi(petunjuk, wp, null)?.berikut?.text).toBe('Belok kanan');
    expect(langkahNavigasi([], wp, wp[0])).toBeNull();
  });

  it('the card shows the next turn and the counted-down distance, and "Lalu" the turn after it', () => {
    const html = renderToStaticMarkup(h(TurnByTurn, { instructions: petunjuk, currentPosition: wp[1], routeWaypoints: wp }));
    expect(html).toContain('Belok kanan');
    expect(html).toContain(`${Math.round(2 * seg)} m`);
    expect(html).toContain('Belok kiri');
    expect(html).toContain(`${Math.round(4 * seg)} m`);
    expect(html).not.toContain('Jalan lurus');
  });
});
