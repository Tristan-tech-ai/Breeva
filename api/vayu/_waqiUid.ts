/**
 * M-F112 (Tristan, 1 Des 2026: "Data stasiun tidak bisa dimuat" on a station near Banyuwangi): WAQI station ids from the
 * bounds list can be negative (3 of the 4 stations around Banyuwangi), and the feed proxy accepted positive ids only, so a
 * tap on most stations answered 400. Any non-zero integer is a station id.
 */
export function uidStasiun(raw: unknown): number | null {
  const v = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(v) && v !== 0 ? v : null;
}

/** A WAQI error that is about the token (invalid key, quota), so that token rests; anything else is about the station. */
export function galatToken(data: unknown): boolean {
  return typeof data === 'string' && /invalid key|over quota|quota|token/i.test(data);
}
