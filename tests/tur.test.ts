import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { perluGulirKeTarget, posisiKartuTur, TINGGI_KARTU_TUR } from '../src/lib/tur';

// M-F69 (uji halaman tamu 360x740, 1 Des): the /profile tour put its card off screen for targets below the fold (the last
// step's "Mengerti" button was outside the viewport) and after the user scrolled (card top -239 px).
const kotak = (top: number, height: number) => ({ top, bottom: top + height, left: 16, width: 328, height });

describe('onboarding tour card stays on screen (M-F69)', () => {
  it('sits below a target near the top', () => {
    const p = posisiKartuTur(kotak(300, 100), 360, 740);
    expect(p.top).toBe(416);
    expect(p.width).toBe(320);
  });

  it('clamps when the target is below the fold', () => {
    const p = posisiKartuTur(kotak(1200, 150), 360, 740);
    expect(p.top).toBe(740 - TINGGI_KARTU_TUR - 16);
  });

  it('clamps when the target scrolled above the viewport', () => {
    const p = posisiKartuTur(kotak(-600, 100), 360, 740);
    expect(p.top).toBe(16);
  });

  it('keeps the card inside narrow screens', () => {
    const p = posisiKartuTur({ top: 100, bottom: 140, left: 300, width: 40, height: 40 }, 320, 568);
    expect(p.left).toBe(16);
    expect(p.left + p.width).toBeLessThanOrEqual(320 - 16);
  });

  it('asks to scroll only when the target is not fully visible', () => {
    expect(perluGulirKeTarget({ top: 100, bottom: 300 }, 740)).toBe(false);
    expect(perluGulirKeTarget({ top: 700, bottom: 900 }, 740)).toBe(true);
    expect(perluGulirKeTarget({ top: -10, bottom: 100 }, 740)).toBe(true);
  });

  it('the tour component uses the clamped layout and scrolls to the target', () => {
    const src = readFileSync('src/components/features/OnboardingTour.tsx', 'utf8');
    expect(src).toMatch(/posisiKartuTur\(rect, window\.innerWidth, window\.innerHeight\)/);
    expect(src).toMatch(/scrollIntoView\(\{ block: 'center' \}\)/);
  });
});
