// Fire detection times in the viewer's own clock (M-F80). The fire cards wrote the satellite time as "2026-11-30 18:23 UTC";
// a judge in Bogor had to add seven hours in their head. Indonesia has no daylight saving, so the zone follows the device's
// UTC offset (+7 WIB, +8 WITA, +9 WIT). The offset, not the zone name: a Windows laptop whose region is not Indonesia names
// "(UTC+07:00) Bangkok, Hanoi, Jakarta" Asia/Bangkok. Any other offset keeps the UTC time, labelled as such.

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const LABEL: Record<number, string> = { 7: 'WIB', 8: 'WITA', 9: 'WIT' };

/** "2026-11-30T18:23Z" -> "1 Des 01.23 WIB" at offset +7; at an offset outside Indonesia "30 Nov 18.23 UTC". Odd input is returned as is. */
export function jamApiSetempat(iso: string, offsetJam: number | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return iso;
  const label = offsetJam != null ? LABEL[offsetJam] : undefined;
  const geser = label ? offsetJam! : 0;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + geser * 3_600_000);
  const hh = String(d.getUTCHours()).padStart(2, '0'), mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${hh}.${mm} ${label ?? 'UTC'}`;
}

/** The device's offset from UTC in hours (+7 for WIB). */
export function offsetPerangkat(): number {
  return -new Date().getTimezoneOffset() / 60;
}
