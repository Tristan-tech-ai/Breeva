/**
 * M-F31 (alur juri Dinas, 1 Des): a page reached by a link must open at its top. Without this, "Rute ke sini" from a
 * /prioritas list scrolled to 2.383 px opened /peta at 1.177 px, with the map above the screen. Back (POP) keeps the
 * browser's own position; a change of query or hash on the same path is not a new page.
 */
export function perluGulirAtas(sebelum: string | null, sekarang: string, jenis: string): boolean {
  return jenis !== 'POP' && sebelum !== null && sebelum !== sekarang;
}
