import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { formatDistance, formatDuration } from '../src/lib/utils';
import { teksTransaksi } from '../src/lib/teksId';

// M-D49: what the signed-in account pages showed on 2 Dec 2026 (ifys account, read only)
describe('M-D49 account pages in Indonesian', () => {
  it('walk durations use Indonesian units (history read "19m 53s")', () => {
    expect(formatDuration(1193)).toBe('19 mnt 53 dtk');
    expect(formatDuration(45)).toBe('45 dtk');
    expect(formatDuration(3900)).toBe('1 j 5 mnt');
  });
  it('distances use a decimal comma (history read "1.60 km")', () => {
    expect(formatDistance(1600)).toBe('1,60 km');
    expect(formatDistance(850)).toBe('850 m');
    expect(formatDistance(3218.688, 'miles')).toBe('2,00 mi');
  });
  it('the two stored English or dotted transaction texts are Indonesian', () => {
    expect(teksTransaksi('Points earned from walking', 'walk')).toBe('Poin dari jalan kaki');
    expect(teksTransaksi('Quest: Jalan kaki 1.25 km', 'quest')).toBe('Misi: Jalan kaki 1,25 km');
    expect(teksTransaksi('Bonus harian', 'bonus')).toBe('Bonus harian');
  });
  it('chart ticks, points left and the leaderboard note are wired', () => {
    const chart = readFileSync('src/components/ui/ChartCard.tsx', 'utf8');
    expect(chart).toContain("toLocaleString('id-ID')");
    const eco = readFileSync('src/pages/EcoImpactPage.tsx', 'utf8');
    expect(eco.split("tickFormatter={(v: number) => (typeof v === 'number' ? v.toLocaleString('id-ID')").length - 1).toBe(2);
    const ach = readFileSync('src/pages/AchievementsPage.tsx', 'utf8');
    expect(ach).toContain('formatAngka(r.remaining, 0, 0)} poin lagi');
    const lb = readFileSync('src/pages/LeaderboardPage.tsx', 'utf8');
    expect(lb).toContain('Pekan ini kamu sementara peringkat #');
  });
  it('M-D47: the offline-ready notice never fades (axe read the fading text at partial opacity)', () => {
    const t = readFileSync('src/components/ui/PWAStatusToast.tsx', 'utf8');
    expect(t).not.toMatch(/exit=\{\{ opacity/);
    expect(t).not.toMatch(/initial=\{\{ opacity/);
  });
});
