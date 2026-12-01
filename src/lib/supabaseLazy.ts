/**
 * M-D24: the account client (supabase-js, about 158 KB of the 330 KB entry chunk) loads only when the app needs it: a
 * session saved on this device, the sign-in and callback pages, or a user who signs in. A guest or a visitor without an
 * account never downloads it. Modules on the start path ask for it with getSupabase(); pages behind sign-in may keep the
 * static import of ./supabase, which lands in their own chunk.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

/** storageKey of the client in ./supabase.ts: present while a session is saved on this device. */
export const SESI_KEY = 'breeva-auth-token';

let klien: SupabaseClient | null = null;
let janji: Promise<SupabaseClient> | null = null;
const pendengar = new Set<(c: SupabaseClient) => void>();

/** The client, loading its module the first time. */
export function getSupabase(): Promise<SupabaseClient> {
  if (klien) return Promise.resolve(klien);
  if (!janji) {
    janji = import('./supabase').then((m) => m.supabase);
    janji.catch(() => { janji = null; }); // offline before the chunk was cached: a later call tries again
  }
  return janji;
}

/** Called by ./supabase.ts once the client exists, however the module was loaded (a page may import it statically). */
export function supabaseDimuat(c: SupabaseClient): void {
  if (klien) return;
  klien = c;
  for (const f of [...pendengar]) f(c);
  pendengar.clear();
}

/** Runs f with the client as soon as it exists (now, if it already does). Returns a function that cancels the wait. */
export function saatSupabaseDimuat(f: (c: SupabaseClient) => void): () => void {
  if (klien) { f(klien); return () => undefined; }
  pendengar.add(f);
  return () => { pendengar.delete(f); };
}

/** Whether the client is loaded (for tests and the start-up check). */
export function supabaseSudahDimuat(): boolean {
  return klien !== null;
}

/** A session (or a sign-in in progress: the PKCE verifier) is saved on this device. */
export function adaSesiTersimpan(store: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): boolean {
  try {
    return !!store && (!!store.getItem(SESI_KEY) || !!store.getItem(`${SESI_KEY}-code-verifier`));
  } catch {
    return false;
  }
}

/** Whether the app must load the account client at start: a saved session, or a sign-in page or its callback. */
export function perluSupabaseSaatMulai(
  loc: { pathname: string; search: string; hash: string } | null = typeof location === 'undefined' ? null : location,
  store?: Pick<Storage, 'getItem'> | null,
): boolean {
  if (adaSesiTersimpan(store === undefined ? (typeof localStorage === 'undefined' ? null : localStorage) : store)) return true;
  if (!loc) return false;
  return /^\/(auth\/callback|login|verify-email|onboarding)/.test(loc.pathname) || /[?&](code|token_hash|error_description)=/.test(loc.search) || /access_token=/.test(loc.hash);
}
