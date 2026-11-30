import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-F91 (uji tab Kontribusi sebagai tamu, 1 Des): a guest tapping Kontribusi met only "Fitur ini butuh akun Breeva", although
// smoke reports never needed an account (the same form guests use on /peta). The guest page of Kontribusi now offers it.
describe('guest Kontribusi offers the smoke report (M-F91)', () => {
  it('the route passes lapor to the guest gate', () => {
    expect(readFileSync('src/App.tsx', 'utf8')).toMatch(/<GuestGate title="Kontribusi" lapor>/);
  });

  it('the gate and the guest page carry it to the report button', () => {
    expect(readFileSync('src/components/auth/GuestGate.tsx', 'utf8')).toMatch(/<GuestOnlyPage title=\{title\} walks=\{walks\} lapor=\{lapor\} \/>/);
    const src = readFileSync('src/pages/GuestOnlyPage.tsx', 'utf8');
    expect(src).toMatch(/\{lapor && \(/);
    expect(src).toMatch(/<LaporButton className="mt-3" getCenter=/);
  });

  it('the promise matches the form: place rounded to 3 decimals, no name or email', () => {
    const lapor = readFileSync('src/lib/lapor.ts', 'utf8');
    expect(lapor).toMatch(/Math\.round\(v \* 1000\) \/ 1000/);
    expect(readFileSync('src/pages/GuestOnlyPage.tsx', 'utf8')).toMatch(/dibulatkan sekitar 100 m, tanpa nama atau email/);
  });
});
