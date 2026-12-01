import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ambilJson } from '../src/lib/ambilJson';

const jawab = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('ambilJson (M-F104): tanpa internet tidak meninggalkan galat tak tertangkap', () => {
  it('jaringan putus -> null, bukan lemparan', async () => {
    const putus = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    await expect(ambilJson('/api/x', putus)).resolves.toBeNull();
  });
  it('jawaban galat server -> null', async () => {
    await expect(ambilJson('/api/x', jawab(502, { status: 'error' }))).resolves.toBeNull();
  });
  it('bukan JSON (misalnya index.html dari server dev) -> null', async () => {
    const html = (async () => new Response('<!doctype html>', { status: 200 })) as unknown as typeof fetch;
    await expect(ambilJson('/api/x', html)).resolves.toBeNull();
  });
  it('jawaban baik -> isinya', async () => {
    await expect(ambilJson<{ status: string }>('/api/x', jawab(200, { status: 'ok' }))).resolves.toEqual({ status: 'ok' });
  });
  it('lapisan stasiun WAQI memakai ambilJson, tidak fetch langsung', () => {
    const src = readFileSync('src/components/map/AQIStationLayer.tsx', 'utf8');
    expect(src).toMatch(/ambilJson/);
    expect(src).not.toMatch(/await fetch\(/);
  });
});
