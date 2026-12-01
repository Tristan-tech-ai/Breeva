import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { adaSesiTersimpan, perluSupabaseSaatMulai, saatSupabaseDimuat, SESI_KEY, supabaseDimuat } from '../src/lib/supabaseLazy';

// M-D24: the account client (supabase-js, ~158 KB of the old 330 KB entry chunk) loads only when needed: a session saved
// on this device, the sign-in and callback pages, or a user who signs in. A guest never downloads it.

const store = (o: Record<string, string>) => ({ getItem: (k: string) => o[k] ?? null });
const loc = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });

describe('when the app loads the account client at start', () => {
  it('not for a visitor without a saved session on the public pages', () => {
    for (const p of ['/', '/peta', '/pantau', '/prioritas', '/home', '/udara/bogor']) expect(perluSupabaseSaatMulai(loc(p), store({}))).toBe(false);
  });

  it('yes with a saved session (or a sign-in in progress), on any page', () => {
    expect(perluSupabaseSaatMulai(loc('/'), store({ [SESI_KEY]: '{}' }))).toBe(true);
    expect(perluSupabaseSaatMulai(loc('/peta'), store({ [`${SESI_KEY}-code-verifier`]: 'x' }))).toBe(true);
  });

  it('yes on the sign-in pages and the OAuth callback', () => {
    expect(perluSupabaseSaatMulai(loc('/auth/callback', '?code=abc'), store({}))).toBe(true);
    expect(perluSupabaseSaatMulai(loc('/login'), store({}))).toBe(true);
    expect(perluSupabaseSaatMulai(loc('/', '', '#access_token=x'), store({}))).toBe(true);
  });

  it('a storage that throws counts as no session', () => {
    expect(adaSesiTersimpan({ getItem: () => { throw new Error('blocked'); } })).toBe(false);
  });
});

describe('the auth listener attaches whoever loads the client', () => {
  it('waits for the client, runs once, and a cancelled wait never runs', () => {
    const seen: string[] = [];
    const batal = saatSupabaseDimuat(() => seen.push('batal'));
    saatSupabaseDimuat((c) => seen.push(`a:${(c as unknown as { id: string }).id}`));
    batal();
    supabaseDimuat({ id: 'k1' } as never);
    supabaseDimuat({ id: 'k2' } as never); // a second load changes nothing
    saatSupabaseDimuat((c) => seen.push(`b:${(c as unknown as { id: string }).id}`)); // after the load: at once
    expect(seen).toEqual(['a:k1', 'b:k1']);
  });
});

describe('no module on the start path imports the client statically', () => {
  // pages behind sign-in may (their own chunk); everything else asks getSupabase()
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f)) files.push(p.replace(/\\/g, '/')); } };
  walk('src');
  const statis = files.filter((f) => !f.endsWith('lib/supabaseLazy.ts') && !f.endsWith('lib/supabase.ts')
    && /^import\s+(?!type\b)[^;]*from\s+'[./]*(lib\/)?supabase'/m.test(readFileSync(f, 'utf8')));

  it('only route pages keep the static import', () => {
    const bukanHalaman = statis.filter((f) => !/src\/pages\//.test(f));
    expect(bukanHalaman).toEqual([]);
  });

  it('none of the public pages a guest opens first is among them', () => {
    // M-D27: ProfilePage too: a guest's Profile tab is the one account page that renders for guests
    const publik = ['ProfilePage', 'ExploreMapPage', 'HomePage', 'LandingPage', 'PantauPage', 'PrioritasPage', 'CityAirPage', 'LoginPage', 'StatusPage', 'ValidasiPage', 'SensorTitikPage'];
    expect(statis.filter((f) => publik.some((p) => f.endsWith(`/${p}.tsx`)))).toEqual([]);
  });
});
