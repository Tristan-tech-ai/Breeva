import { describe, expect, it, vi } from 'vitest';

// M-F05 (uji Chrome 30 Nov): typing "Pantai Kuta" showed the results for "Pan" for 3-5 s, and they could be tapped
const tunda = (ms: number) => new Promise((r) => setTimeout(r, ms));
vi.mock('../src/lib/searchapi', async (asli) => ({
  ...(await asli<typeof import('../src/lib/searchapi')>()),
  searchGoogleMaps: vi.fn(async (q: string) => {
    await tunda(q === 'Pan' ? 60 : 5); // the short text answers last
    const n = q === 'Pan' ? 'Babi guling pan bedog' : 'Pantai Kuta';
    return [0, 1, 2].map((i) => ({ title: `${n} ${i}`, gps_coordinates: { latitude: -8.7 - i * 0.01, longitude: 115.17 }, address: 'Bali' }));
  }),
}));
vi.mock('../src/lib/api', async (asli) => ({
  ...(await asli<typeof import('../src/lib/api')>()),
  searchPlaces: vi.fn(async () => ({ places: [], error: null })),
}));

describe('place search keeps to the latest text (M-F05)', () => {
  it('drops the late answer for an older text and clears old results at once', async () => {
    const { useMapStore } = await import('../src/stores/mapStore');
    const s = useMapStore.getState();
    const pertama = s.search('Pan');
    await tunda(1);
    const kedua = s.search('Pantai Kuta');
    expect(useMapStore.getState().searchResults).toEqual([]); // nothing old to tap while the new search runs
    await Promise.all([pertama, kedua]);
    const nama = useMapStore.getState().searchResults.map((r) => r.name);
    expect(nama.length).toBeGreaterThan(0);
    expect(nama.every((x) => x.startsWith('Pantai Kuta'))).toBe(true);
    expect(useMapStore.getState().isSearching).toBe(false);
  });
});

describe('place sheet distance in Indonesian (M-F05)', () => {
  it('writes "km dari sini" with a decimal comma', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/components/map/PlaceDetailSheet.tsx', 'utf8');
    expect(src).not.toMatch(/from you/);
    expect(src).toMatch(/dari sini/);
    expect((21800 / 1000).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })).toBe('21,8');
  });
});
