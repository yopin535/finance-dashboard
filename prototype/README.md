# Finance Dashboard — Prototipe Gelombang 3 (arah Fianz)

Lead builder: Saori. Build ulang mengikuti mockup Bidara v3 yang
disetujui Paint + SPESIFIKASI-TEMPLATE-FIANZ.md. TypeScript + React +
Vite statis; logika hitung, registry setting, dan dataset dummy v3
beku dipakai ulang dari Gelombang 2 tanpa mengubah angka
(Live Rp31.840.000; Uji/Demo Rp239.520.000; rak tidak pernah dijumlah).

## Menjalankan

- Pratinjau tercepat: buka `dist/index.html` (satu berkas statis,
  tanpa server, tanpa jaringan).
- Pengembangan: `npm install`, lalu `npm run dev`.
- Build: `npm run build` (typecheck + Vite, hasil satu berkas HTML).
- Uji hitungan: `npm test` — inti hitungan vs angka kunci v3.

## Isi

- `src/App.tsx` — shell Fianz: sidebar berkelompok ±240px (menu
  lengkap Ringkasan, Trading, Investasi, Kas & Bank, Utang &
  Piutang, Pemasukan & Pengeluaran, Target, Laporan, Pengaturan,
  Profil), header (rak aktif, waktu data terakhir, Algo Trading,
  cari posisi, peringatan, tema, profil, refresh simulasi), pasangan
  kartu KPI Live violet vs Uji/Demo netral garis putus-putus, grafik
  P/L akurat (sumbu, garis nol, negatif di bawah nol, rentang,
  tooltip presisi), kolom kanan ringkasan akun, ubin kesehatan EA,
  tabel posisi + filter pil, detail akun, Target lokal, placeholder
  modul, Pengaturan dari registry, strip sticky + nav bawah di HP,
  ikon SVG outline satu keluarga.
- `src/styles.css` — token bernama Fianz (violet #6E39FF, gelap
  #111112/#18181A, terang #F5F5F5/#FFFFFF, Plus Jakarta Sans +
  fallback sistem tanpa font eksternal/jaringan). Gelap/terang
  struktur identik.
- `src/calc.ts` — inti hitungan murni Gelombang 2, tidak diubah:
  USC ÷100 → USD → IDR, total gabungan hanya patokan, kurs manual
  menang, kurs hilang = total tidak lengkap (null), basi akun/kurs,
  risiko SL (tanpa SL = tidak terhitung), pending di luar margin.
- `src/settings.ts` — registry setting terpusat; tiga status
  berlabel (berfungsi / tersimpan belum beraksi / rancangan EA-risk
  belum tersambung), lokal per perangkat, validasi, reset, konfirmasi
  berlabel rak + catatan perubahan lokal untuk setting audit.
  Perubahan Gelombang 3: tema `gelap`/`terang` (bawaan gelap) dan
  batas harian EA bawaan contoh dummy Rp500.000 (rancangan).
- `src/data/dataset-dummy.json` — dataset v3 kukiza persis seperti
  Gelombang 2, tidak diubah.

## Batas yang dijaga

Data dummy saja; tanpa data asli, kredensial, kunci API, panggilan
jaringan keuangan/font eksternal, atau eksekusi uang
(order/transfer/withdraw); kontrol EA/risk hanya rancangan berlabel.
Tidak ada auth/backend dan tidak ada layanan yang didaftarkan.

## Catatan platform publik multi-profil (belum dibangun)

Platform nantinya publik multi-profil. Dampak yang harus dirancang
sebelum tahap itu: autentikasi dan sesi, isolasi data/setting/target
per profil (saat ini lokal per perangkat satu profil), otorisasi
peran, audit perubahan per pengguna, pemisahan kredensial sumber
data per profil di penyimpanan aman server (tidak pernah di klien),
rate limit dan perlindungan penyalahgunaan, serta kebijakan privasi/
retensi. Prototipe ini sengaja tidak membangun auth/backend dan
tidak mendaftarkan layanan apa pun.
