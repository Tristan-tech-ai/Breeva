import { afterEach, describe, expect, it, vi } from 'vitest';
import { webglAda } from '../src/lib/webgl';

// M-D193: the home page draws its 3D particles only where WebGL exists (a laptop without a GPU driver threw
// "Error creating WebGL context" on every visit).
describe('webglAda', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const kanvas = (ctx: unknown) => ({ createElement: () => ({ getContext: () => ctx }) });
  it('is true when a WebGL context can be made', () => {
    vi.stubGlobal('document', kanvas({ getExtension: () => ({ loseContext: () => {} }) }));
    expect(webglAda()).toBe(true);
  });
  it('is false when no WebGL context can be made', () => {
    vi.stubGlobal('document', kanvas(null));
    expect(webglAda()).toBe(false);
  });
  it('is false when asking throws or there is no document', () => {
    vi.stubGlobal('document', { createElement: () => { throw new Error('no canvas'); } });
    expect(webglAda()).toBe(false);
    vi.stubGlobal('document', undefined);
    expect(webglAda()).toBe(false);
  });
});
