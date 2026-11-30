// Keyboard for the place search list (M-F79). The results are role="option" buttons in a listbox, but Tab from the input
// went to the clear and filter buttons and the list closed on blur, so a keyboard-only visitor could type a place and never
// pick it. Following the WAI-ARIA combobox pattern, focus stays in the input: ArrowDown/ArrowUp move a highlighted option
// (aria-activedescendant), Enter picks it (the first option when none is highlighted), Escape closes the list.

export type AksiTombol = { jenis: 'pindah'; ke: number } | { jenis: 'pilih'; ke: number } | { jenis: 'tutup' } | null;

/** What a key in the search input does, given the highlighted index (-1 = none) and the number of options. */
export function tombolCari(key: string, aktif: number, jumlah: number): AksiTombol {
  if (key === 'Escape') return { jenis: 'tutup' };
  if (jumlah <= 0) return null;
  if (key === 'ArrowDown') return { jenis: 'pindah', ke: aktif < 0 ? 0 : (aktif + 1) % jumlah };
  if (key === 'ArrowUp') return { jenis: 'pindah', ke: aktif <= 0 ? jumlah - 1 : aktif - 1 };
  if (key === 'Enter') return { jenis: 'pilih', ke: aktif >= 0 && aktif < jumlah ? aktif : 0 };
  return null;
}
