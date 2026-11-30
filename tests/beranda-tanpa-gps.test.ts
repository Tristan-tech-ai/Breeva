import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// M-F82 (Beranda di laptop tanpa izin lokasi, 1 Des): /home asked for the air reading only after a GPS fix, so a visitor who
// refused or ignored the location prompt saw coloured roads but no ISPU at all, while /peta showed "81 ISPU" for the same
// centre. Beranda now reads the field at the map centre until a fix arrives; a GPS reading always wins.
const PUSAT = { aqi: 81, level: 'moderate', pm25: 26.4, no2: 20, pm10: Number.NaN, o3: Number.NaN, co: Number.NaN, so2: null,
  timestamp: 't', location: { lat: -6.6, lng: 106.8 }, layer_source: 5 };
const GPS = { ...PUSAT, aqi: 99, pm25: 35.01 };

let jawabPusat: (() => void) | null = null;
const readFieldArea = vi.fn((c: { lat: number; lng: number }) => {
  // the centre (Kebun Raya Bogor, rounded) answers when the test says so; the GPS point answers at once
  if (Math.abs(c.lat + 6.6) < 0.001 && Math.abs(c.lng - 106.8) < 0.001) return new Promise((r) => { jawabPusat = () => r(PUSAT); });
  return Promise.resolve(c.lat < -6 && c.lat > -7 ? GPS : null);
});
vi.mock('../src/lib/field/areaClient', async (asli) => ({ ...(await asli<typeof import('../src/lib/field/areaClient')>()), readFieldArea }));

let jawabGps: ((p: unknown) => void) | null = null;
beforeAll(() => {
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (ok: (p: unknown) => void) => { jawabGps = ok; }, // the prompt is not answered
      watchPosition: () => 1,
      clearWatch: () => {},
    },
  });
});
afterAll(() => vi.unstubAllGlobals());
const tunggu = () => new Promise((r) => setTimeout(r, 10));

describe('Beranda reading without a GPS fix (M-F82)', () => {
  it('shows the field reading of the map centre while the location prompt is open', async () => {
    const { useMapStore } = await import('../src/stores/mapStore');
    useMapStore.setState({ currentAQI: null, center: { lat: -6.598, lng: 106.799 } });
    useMapStore.getState().startLocating();
    jawabPusat!();
    await tunggu();
    expect(useMapStore.getState().currentAQI?.aqi).toBe(81);
  });

  it('a GPS fix replaces it, and a late centre answer never overwrites the GPS reading', async () => {
    const { useMapStore } = await import('../src/stores/mapStore');
    useMapStore.getState().stopLocating?.();
    useMapStore.setState({ currentAQI: null, center: { lat: -6.598, lng: 106.799 } });
    useMapStore.getState().startLocating();
    jawabGps!({ coords: { latitude: -6.59872, longitude: 106.80963, accuracy: 20 } }); // FT Unpak, before the centre answers
    await tunggu();
    expect(useMapStore.getState().currentAQI?.aqi).toBe(99);
    jawabPusat!(); // the centre answers late
    await tunggu();
    expect(useMapStore.getState().currentAQI?.aqi).toBe(99);
  });

  it('does not ask for the centre when a reading is already there', async () => {
    const { useMapStore } = await import('../src/stores/mapStore');
    useMapStore.getState().stopLocating?.();
    useMapStore.setState({ currentAQI: GPS as never, center: { lat: -6.598, lng: 106.799 } });
    readFieldArea.mockClear();
    useMapStore.getState().startLocating();
    await tunggu();
    expect(readFieldArea).not.toHaveBeenCalled();
  });
});
