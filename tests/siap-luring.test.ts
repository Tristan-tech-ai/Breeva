import { describe, expect, it } from 'vitest';
import { keadaanSw, pesanSiapLuring } from '../src/lib/pwa/siapLuring';

// M-D33: /status promises the offline demo only once the service worker controls the page (gladi 2 Des: a first visit
// saved the region, went offline at once, and the page did not open).
describe('ready for offline use', () => {
  it('reads the service worker state', () => {
    expect(keadaanSw({ serviceWorker: { controller: {} } })).toEqual({ adaSw: true, kendali: true });
    expect(keadaanSw({ serviceWorker: { controller: null } })).toEqual({ adaSw: true, kendali: false });
    expect(keadaanSw({})).toEqual({ adaSw: false, kendali: false });
  });

  it('says nothing when ready, asks for one reload while the worker does not yet control the page', () => {
    expect(pesanSiapLuring({ adaSw: true, kendali: true })).toBeNull();
    expect(pesanSiapLuring({ adaSw: true, kendali: false })).toMatch(/muat ulang halaman ini sekali/);
    expect(pesanSiapLuring({ adaSw: false, kendali: false })).toMatch(/tidak bisa membuka Breeva tanpa internet/);
  });
});
