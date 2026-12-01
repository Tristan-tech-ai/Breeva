import { beforeEach, describe, expect, it, vi } from 'vitest';

// M-D24: authStore.initialize loads the account client only when a session is saved on this device (or on the sign-in
// pages); with one it restores the user as before, without one it never asks for the client.
const lazy = vi.hoisted(() => ({ perlu: false, dipanggil: 0 }));
vi.mock('../src/lib/supabaseLazy', () => ({
  perluSupabaseSaatMulai: () => lazy.perlu,
  adaSesiTersimpan: () => lazy.perlu,
  getSupabase: async () => {
    lazy.dipanggil++;
    const chain: Record<string, unknown> = {};
    for (const k of ['from', 'select', 'eq', 'update', 'upsert']) chain[k] = () => chain;
    chain.maybeSingle = async () => ({ data: { id: 'u1', full_name: 'Uji' }, error: null });
    chain.single = chain.maybeSingle;
    return {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'uji@contoh.test' }, access_token: 't' } } }) },
      from: () => chain,
      rpc: () => Promise.resolve({ data: 0 }),
    };
  },
  saatSupabaseDimuat: () => () => undefined,
  supabaseDimuat: () => undefined,
}));

describe('start-up of the account state (M-D24)', () => {
  beforeEach(() => { lazy.dipanggil = 0; vi.resetModules(); });

  it('without a saved session: initialised at once, the client never asked for', async () => {
    lazy.perlu = false;
    const { useAuthStore } = await import('../src/stores/authStore');
    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState().isInitialized).toBe(true);
    expect(useAuthStore.getState().user).toBeNull();
    expect(lazy.dipanggil).toBe(0);
  });

  it('with a saved session: the client loads and the user is restored', async () => {
    lazy.perlu = true;
    const { useAuthStore } = await import('../src/stores/authStore');
    await useAuthStore.getState().initialize();
    expect(lazy.dipanggil).toBeGreaterThan(0);
    expect(useAuthStore.getState().user?.id).toBe('u1');
    expect(useAuthStore.getState().isInitialized).toBe(true);
  });
});
