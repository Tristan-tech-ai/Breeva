import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { csvTitikKab, kalimatKeadaanKab, kalimatTitikKab, namaDariSlug, tautanPantau, usulanNasional, wilayahTitik, type DataKabTitik } from '../src/lib/sensorTitik';

const D: DataKabTitik = {
  slug: 'kabupaten-bogor', nama: 'Kabupaten Bogor', provinsi: 'Jawa Barat', dibuat: '2026-12-01T12:00Z', sel_m: 1000, label: 'indikatif',
  uji_metode: { lolos_urutan_dari_9: 8, spearman: 0.27, teruji: false }, penduduk: 5_612_345, sel_jumlah: 2900, sensor_ada: 0, stasiun_ada: 2,
  jarak_median_penduduk_km: 14.26, kandidat: 2500, kurva_manfaat_pct: [12.5, 20.1],
  titik: [
    { peringkat: 1, nama: 'SD Negeri Contoh 1', jenis: 'school', lat: -6.5, lon: 106.8, manfaat_pct: 12.5, kumulatif_pct: 12.5, penduduk_2km: 45_678, jarak_titik_ukur_km: 15.3 },
    { peringkat: 2, nama: 'sel 1 km', jenis: 'sel', lat: -6.6, lon: 106.9, manfaat_pct: 7.6, kumulatif_pct: 20.1, penduduk_2km: 0, jarak_titik_ukur_km: null },
  ],
  ukur: [[-6.4, 106.8]], kabut: { png: 'kabupaten-bogor.png', bounds: [[-6.8, 106.4], [-6.3, 107.2]], piksel: [90, 55] },
};

describe('titik sensor setiap kab/kota (M-F121)', () => {
  it('?wilayah= memilih halaman pilot atau kab/kota; isian aneh kembali ke pilot', () => {
    expect(wilayahTitik('kota_bogor')).toEqual({ pilot: 'kota_bogor' });
    expect(wilayahTitik('kota-bogor')).toEqual({ pilot: 'kota_bogor' });
    expect(wilayahTitik('kota-denpasar')).toEqual({ pilot: 'badung_denpasar' });
    expect(wilayahTitik('kabupaten-badung')).toEqual({ pilot: 'badung_denpasar' });
    expect(wilayahTitik('kabupaten-bogor')).toEqual({ slug: 'kabupaten-bogor' });
    expect(wilayahTitik('../rahasia')).toEqual({ pilot: 'badung_denpasar' });
    expect(wilayahTitik(null)).toEqual({ pilot: 'badung_denpasar' });
  });
  it('usulan di peta: di titik 1 bila ada berkasnya, tautannya membuka halaman kab/kota itu', () => {
    const k = { slug: 'kabupaten-karangasem', nama: 'Kabupaten Karangasem', lat: -8.4, lon: 115.6 };
    const a = usulanNasional(k, { peringkat: 7, alasan: 'banyak penduduk' }, [-8.45, 115.61, 'SMP Negeri 1 Contoh', 9.87]);
    expect([a.lat, a.lon]).toEqual([-8.45, 115.61]);
    expect(a.tautan).toBe('/sensor/titik?wilayah=kabupaten-karangasem');
    expect(a.teksTautan).toBe('Titik sensor kab/kota ini');
    expect(a.kalimat).toMatch(/Usulan pertama: SMP Negeri 1 Contoh, mengurangi kebutaan peta Kabupaten Karangasem sekitar 9,9%\. banyak penduduk\./);
    expect(a.judul).toBe('Usulan prioritas nasional ke-7: Kabupaten Karangasem');
    const b = usulanNasional(k, undefined, null);
    expect([b.lat, b.lon]).toEqual([-8.4, 115.6]);
    expect(b.peringkat).toBe(999);
    expect(b.tautan).toBe('/sensor/titik?wilayah=kabupaten-karangasem');
  });
  it('tombol ke halaman pemantauan wilayah yang sama (Tristan 1 Des)', () => {
    expect(tautanPantau({ pilot: 'kota_bogor' }, 'Kota Bogor')).toEqual({ ke: '/pantau/kota-bogor', teks: 'Lihat pemantauan udara Kota Bogor' });
    expect(tautanPantau({ pilot: 'badung_denpasar' }, 'Badung–Denpasar').ke).toBe('/pantau/badung-denpasar');
    expect(tautanPantau({ slug: 'kabupaten-lebak' }, 'Kabupaten Lebak').ke).toBe('/pantau/kabupaten-lebak');
    expect(readFileSync('src/pages/SensorTitikPage.tsx', 'utf8')).toMatch(/data-cta-pantau/);
  });
  it('nama dari slug selagi indeks belum termuat', () => {
    expect(namaDariSlug('kabupaten-lebak')).toBe('Kabupaten Lebak');
    expect(namaDariSlug('batang')).toBe('Batang');
  });
  it('kalimat dan CSV', () => {
    expect(kalimatKeadaanKab(D)).toBe('Kabupaten Bogor: 2 titik ukur di dalam wilayah (0 sensor warga, 2 stasiun). Dari 5.612.000 penduduknya, separuh tinggal lebih dari 14,3 km dari titik ukur terdekat, jadi angka peta di sini indikatif.');
    expect(kalimatKeadaanKab({ ...D, stasiun_ada: 0, jarak_median_penduduk_km: null })).toBe('Kabupaten Bogor: belum ada sensor atau stasiun di dalam wilayah.');
    expect(kalimatTitikKab(D.titik[0], D.nama)).toBe('Mengurangi kebutaan peta Kabupaten Bogor sekitar 12,5%; sekitar 45.700 orang tinggal dalam 2 km; titik ukur terdekat sekarang 15,3 km.');
    expect(kalimatTitikKab(D.titik[1], D.nama)).toBe('Mengurangi kebutaan peta Kabupaten Bogor sekitar 7,6%; belum ada titik ukur di dekatnya.');
    const csv = csvTitikKab(D).trim().split('\n');
    expect(csv).toHaveLength(3);
    expect(csv[0]).toBe('peringkat,nama,jenis,lat,lon,kebutaan_berkurang_pct,kumulatif_pct,penduduk_2km,titik_ukur_terdekat_km,kabkota,label');
    expect(csv[2]).toBe('2,sel 1 km,sel penduduk 1 km,-6.6,106.9,7.6,20.1,0,,Kabupaten Bogor,indikatif');
  });
  it('popup usulan nasional, halaman kab/kota, dan halaman titik sensor saling bertaut', () => {
    expect(readFileSync('src/components/map/LapisanAplikasi.ts', 'utf8')).toMatch(/usulanNasional\(k, nas\.urutan\.get\(k\.slug\), nas\.titikKab\?\.kabkota\[k\.slug\]\?\.t1\)/);
    expect(readFileSync('src/components/pantau/KabKotaView.tsx', 'utf8')).toMatch(/\/sensor\/titik\?wilayah=\$\{k\.slug\}/);
    const page = readFileSync('src/pages/SensorTitikPage.tsx', 'utf8');
    // ?wilayah first; without it the pilot of the visitor's clock (M-D59)
    expect(page).toMatch(/wilayahTitik\(new URLSearchParams\(search\)\.get\('wilayah'\) \?\? petaStartRegion\(null, deviceTimeZone\(\)\)\.name\)/);
    expect(page).toMatch(/kembali\(navigate, '\/pantau'\)/);
  });
});

// M-F121: axe flagged the dark-mode monitoring link (white on sky-600 below 4.5:1)
describe('monitoring link contrast on the sensor-site page', () => {
  it('stays sky-700 or darker in dark mode', () => {
    const src = readFileSync('src/pages/SensorTitikPage.tsx', 'utf8');
    expect(src).toMatch(/data-cta-pantau className="[^"]*dark:bg-sky-700/);
    expect(src).not.toMatch(/data-cta-pantau className="[^"]*dark:bg-sky-600/);
  });
});


describe('M-D18: the kab/kota files on the 300 m grid', async () => {
  const { DIR_TITIK_KAB, jenisKataKab, teksSel } = await import('../src/lib/sensorTitik');
  it('reads the new folder and names the grid from the file', () => {
    expect(DIR_TITIK_KAB).toBe('v/nasional/titik_sensor_v2');
    expect(teksSel(300)).toBe('300 m');
    expect(teksSel(1000)).toBe('1 km');
    expect(jenisKataKab('sel', 300)).toBe('sel penduduk 300 m');
    expect(jenisKataKab('sel', 1000)).toBe('sel penduduk 1 km');
  });
});
