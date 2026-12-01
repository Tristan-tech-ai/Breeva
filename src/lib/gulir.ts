/**
 * M-F31 (alur juri Dinas, 1 Des): a page reached by a link must open at its top. Without this, "Rute ke sini" from a
 * /prioritas list scrolled to 2.383 px opened /peta at 1.177 px, with the map above the screen. Back (POP) keeps the
 * browser's own position; a change of query or hash on the same path is not a new page.
 */
export function perluGulirAtas(sebelum: string | null, sekarang: string, jenis: string): boolean {
  return jenis !== 'POP' && sebelum !== null && sebelum !== sekarang;
}

/**
 * M-F114 (M-D08 brought forward, Tristan 1 Des: "kembali ... di lempar ke awal"): the browser's own Back position is lost
 * when the page draws its list after loading (/prioritas: 1.493 rows), so the position of each history entry is kept and
 * put back once the page is tall enough (or after 3 s, as far as it goes).
 */
export const kunciGulir = (key: string): string => `breeva-gulir:${key}`;
export function bisaPulih(y: number, tinggiDokumen: number, tinggiLayar: number): boolean {
  return y > 0 && tinggiDokumen - tinggiLayar >= y;
}
