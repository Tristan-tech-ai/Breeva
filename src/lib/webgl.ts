/**
 * M-D193: whether this browser can make a WebGL context. The home page's 3D particles are drawn only then: a laptop without
 * a working GPU driver threw "Error creating WebGL context" on every visit. The test context is released at once.
 */
export function webglAda(): boolean {
  try {
    if (typeof document === 'undefined' || !document) return false;
    const c = document.createElement('canvas') as HTMLCanvasElement;
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension?.('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
