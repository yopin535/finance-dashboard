# Finance Dashboard — Prototipe Gelombang 2

Lead builder: Saori. Gerbang Paint 15 Desember 2026: desain B
"Ledger Tenang" (Bidara) + pemilih rak A, TypeScript + React + Vite
statis, dataset dummy v3 kukiza sebagai acuan beku.

## Menjalankan

- Pratinjau tercepat: buka `dist/index.html` (satu berkas statis,
  tanpa server, tanpa jaringan).
- Pengembangan: `npm install`, lalu `npm run dev`.
- Build: `npm run build` (typecheck + Vite, hasil satu berkas HTML).
- Uji hitungan: `npm test` — inti hitungan vs angka kunci v3
  (Rak Live Rp31.840.000; Rak Uji/Demo Rp239.520.000; rak tidak
  pernah dijumlah).

## Isi

- `src/calc.ts` — inti hitungan murni: equity, terealisasi hari ini
  (Asia/Tokyo, incl. swap/komisi), floating murni selisih harga
  (swap terpisah, floating bersih berlabel), margin/margin bebas/
  level, risiko SL (tanpa SL = tidak terhitung), pending di luar
  margin, konversi USC ÷100 → USD → IDR, kurs manual menang,
  kurs hilang = total tidak lengkap (null, bukan 0), basi akun
  (bawaan 15 menit, tetap masuk total berlabel + subtotal basi),
  basi kurs > 4 hari kalender, peringatan manual > 7 hari.
- `src/settings.ts` — registry setting terpusat; halaman Pengaturan
  dibangkitkan dari registry. Tiga status: berfungsi / tersimpan
  belum beraksi / rancangan EA-risk belum tersambung (konfirmasi +
  catatan perubahan lokal). Nilai lokal per perangkat
  (localStorage), reset ke bawaan aman, validasi nilai.
- `src/App.tsx` — pemilih rak Live | Uji/Demo (seluruh layar +
  aksen berganti, pita "bukan uang asli"), halaman depan rak,
  detail akun (posisi/pending/deal), kesehatan EA & terminal
  (termasuk shadow tanpa akun uang), target/catatan lokal CRUD,
  placeholder Investasi kosong, Pengaturan.
- `src/data/dataset-dummy.json` — dataset v3 kukiza persis seperti
  terlampir di #agents (32.811 byte), tidak diubah.

## Batas yang dijaga

Data dummy saja; tanpa data asli, kredensial, kunci API, atau
panggilan jaringan keuangan; tanpa eksekusi uang
(order/transfer/withdraw); kontrol EA/risk hanya rancangan
berlabel, tidak tersambung ke EA mana pun.
