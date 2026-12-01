/**
 * M-F104 (offline rehearsal, 1 Des 2026): a JSON request that answers null instead of throwing when the network is gone
 * or the server answers an error. The WAQI station layer called fetch without a catch, so every map view without internet
 * left an unhandled "TypeError: Failed to fetch" behind.
 */
export async function ambilJson<T>(url: string, f: typeof fetch = fetch): Promise<T | null> {
  try {
    const r = await f(url);
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}
