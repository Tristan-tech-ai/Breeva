import { describe, expect, it } from 'vitest';
import { batasLaju, BATAS_LONCAT_MOTOR_MPS, ringkasMotor } from '../src/lib/walkLaju';
import { useWalkStore } from '../src/stores/walkStore';

// M-D113 (Tristan 2 Des, photo: "0,00 KM" on a motorcycle trip): the walking cap (2 x 1,94 m/s) dropped every fix on a
// motorcycle. Fixes 80 m apart every 5 s (16 m/s, about 58 km/h) must count for a motorcycle and still not for walking.
const titik = (i: number) => ({ lat: -6.59872 + i * 0.00072, lng: 106.80963, timestamp: new Date(Date.UTC(2026, 11, 2, 10, 0, i * 5)).toISOString() });

function jalankan(transport: string): number {
  useWalkStore.setState({ routePoints: [], distanceMeters: 0, speedWarnings: 0, activeTransportMode: transport, maxSpeed: 1.94 });
  for (let i = 0; i < 6; i++) useWalkStore.getState().addRoutePoint(titik(i));
  return useWalkStore.getState().distanceMeters;
}

describe('motorcycle trips cover distance (M-D113)', () => {
  it('the speed cap depends on the mode', () => {
    expect(batasLaju('walking', 1.94)).toBeCloseTo(3.88);
    expect(batasLaju('motorcycle', 1.94)).toBe(BATAS_LONCAT_MOTOR_MPS);
    expect(batasLaju(undefined, 1.94)).toBeCloseTo(3.88);
  });

  it('fixes at 58 km/h add up on a motorcycle and are dropped when walking', () => {
    const motor = jalankan('motorcycle');
    expect(motor).toBeGreaterThan(390);
    expect(motor).toBeLessThan(410);
    expect(jalankan('walking')).toBe(0);
    expect(useWalkStore.getState().speedWarnings).toBe(5);
  });

  it('a jump faster than 126 km/h is still dropped on a motorcycle', () => {
    useWalkStore.setState({ routePoints: [], distanceMeters: 0, activeTransportMode: 'motorcycle', maxSpeed: 1.94 });
    useWalkStore.getState().addRoutePoint(titik(0));
    useWalkStore.getState().addRoutePoint({ lat: -6.59872 + 0.01, lng: 106.80963, timestamp: titik(1).timestamp }); // 1,1 km in 5 s
    expect(useWalkStore.getState().distanceMeters).toBe(0);
  });

  it('the end note of a motor trip gives distance and time and says there are no points', () => {
    expect(ringkasMotor(14400, 1500)).toBe('Perjalanan motor selesai: 14,4 km dalam 25 menit. Motor tidak diberi poin dan tidak masuk riwayat jalan kaki.');
  });
});
