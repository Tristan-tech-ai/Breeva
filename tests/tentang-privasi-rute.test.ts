import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M-F118 (pertanyaan Tristan 1 Des: "kita tidak pakai Valhalla?"): routes are computed on the device since Breeva 3;
// About and Privacy still said route requests go to a Valhalla server.
describe('Tentang dan Privasi sesuai cara rute dihitung (M-F118)', () => {
  it('tidak lagi menyebut Valhalla atau OpenRouteService', () => {
    for (const f of ['AboutPage', 'PrivacyPage']) expect(readFileSync(`src/pages/${f}.tsx`, 'utf8'), f).not.toMatch(/Valhalla|OpenRouteService/);
  });
  it('Privasi menulis rute dihitung di perangkat', () => {
    expect(readFileSync('src/pages/PrivacyPage.tsx', 'utf8')).toMatch(/Rute: dihitung di perangkatmu/);
  });
});
