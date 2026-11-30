import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// M-F25 (uji alur juri di FT Unpak, 1 Des): after the first GPS fix Beranda wrote "ISPU 194, Tidak Sehat" from the old
// API (PM2,5 144,4, confidence 0,3) while the field cell under the same point held 35 µg/m³ and /pantau Kota Bogor 40,2.
// Inside a field region the reading must come from the field; the API stays the fallback outside it.
const SEL_MEDAN = { aqi: 99, level: 'moderate', pm25: 35.01, no2: 80.75, pm10: Number.NaN, o3: Number.NaN, co: Number.NaN, so2: null,
  timestamp: '2026-11-30T16:24:17Z', location: { lat: -6.6, lng: 106.81 }, layer_source: 5 };
const API = { aqi: 197, level: 'unhealthy', pm25: 144.4, no2: 93.6, pm10: 0, o3: 0, co: 0, so2: null, timestamp: 'x', location: { lat: 0, lng: 0 } };

const readFieldArea = vi.fn(async (c: { lat: number; lng: number }) => (c.lat < -6 && c.lat > -7 && c.lng > 106.7 && c.lng < 106.9 ? SEL_MEDAN : null));
const getAirQuality = vi.fn(async () => ({ data: API, error: null }));
vi.mock('../src/lib/field/areaClient', async (asli) => ({ ...(await asli<typeof import('../src/lib/field/areaClient')>()), readFieldArea }));
vi.mock('../src/lib/api', async (asli) => ({ ...(await asli<typeof import('../src/lib/api')>()), getAirQuality }));

let posisi = { latitude: -6.59872, longitude: 106.80963 };
beforeAll(() => {
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { ...posisi, accuracy: 20 } }),
      watchPosition: () => 1,
      clearWatch: () => {},
    },
  });
});
afterAll(() => vi.unstubAllGlobals());

const tunggu = () => new Promise((r) => setTimeout(r, 10));

describe('Beranda reading after the GPS fix (M-F25)', () => {
  it('uses the field cell inside a field region and never calls the old API', async () => {
    const { useMapStore } = await import('../src/stores/mapStore');
    useMapStore.setState({ currentAQI: null });
    useMapStore.getState().startLocating(true);
    await tunggu();
    expect(readFieldArea).toHaveBeenCalledWith({ lat: -6.6, lng: 106.81 }); // the rounded point, as before
    expect(getAirQuality).not.toHaveBeenCalled();
    expect(useMapStore.getState().currentAQI?.pm25).toBe(35.01);
  });

  it('falls back to the API outside every field region', async () => {
    const { useMapStore } = await import('../src/stores/mapStore');
    useMapStore.getState().stopLocating?.();
    posisi = { latitude: -6.9175, longitude: 107.6191 }; // Bandung: no field
    useMapStore.setState({ currentAQI: null });
    useMapStore.getState().startLocating(true);
    await tunggu();
    expect(getAirQuality).toHaveBeenCalledWith({ lat: -6.92, lng: 107.62 });
    expect(useMapStore.getState().currentAQI?.pm25).toBe(144.4);
  });

  it('the walk recorder refreshes through the same field-first reading', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/stores/walkStore.ts', 'utf8');
    expect(src).toMatch(/ms\.fetchAreaReading\(point\)/);
    expect(src).not.toMatch(/ms\.fetchAirQuality\(/);
  });
});
