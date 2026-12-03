import { describe, expect, it } from 'vitest';
import { jumlahWorkerAsap } from '../src/lib/nasional/ubinView';

describe('jumlahWorkerAsap (M-D215)', () => {
  it('keeps one core for the page and uses up to four workers', () => {
    expect(jumlahWorkerAsap(8)).toBe(4);
    expect(jumlahWorkerAsap(4)).toBe(3);
    expect(jumlahWorkerAsap(2)).toBe(1);
  });
  it('falls back to one worker when the core count is unknown or tiny', () => {
    expect(jumlahWorkerAsap(undefined)).toBe(1);
    expect(jumlahWorkerAsap(0)).toBe(1);
    expect(jumlahWorkerAsap(1)).toBe(1);
  });
});
