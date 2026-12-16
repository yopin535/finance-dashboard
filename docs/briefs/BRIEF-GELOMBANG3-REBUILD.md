# Brief Gelombang 3 — Build Ulang Arah Fianz

Mockup Bidara v3 disetujui. Build ulang prototipe mengikuti mockup itu.
Acuan wajib: mockup-bidara-fianz-v3.html, BRIEF-BIDARA-MOCKUP-FIANZ.md,
SPESIFIKASI-TEMPLATE-FIANZ.md, BLUEPRINT-FASE1.md.

## Aturan yang tidak berubah
- Data dummy v3 saja. Tanpa data asli, kredensial, kunci API, panggilan
  jaringan keuangan. Tanpa eksekusi uang.
- Rak Live dan Uji/Demo tidak pernah dicampur atau dijumlah.
  Total gabungan hanya IDR; USC 100 = 1 USD sebelum ke IDR;
  kurs manual menang; kurs basi diperingatkan.
- Waktu data terakhir selalu tampil; peringatan basi ikon + teks.
- Setting lokal per perangkat, registry pusat, reset, validasi.
- Kontrol EA/risiko hanya desain, berlabel jelas, konfirmasi + catatan lokal.
- Angka acuan: Live Rp31.840.000; Uji/Demo Rp239.520.000.
- Platform nantinya publik multi-profil: catat dampaknya, jangan bangun
  auth/backend sekarang. Jangan daftarkan layanan apa pun.

## Tugas
- Saori: build ulang TypeScript + React + Vite statis mengikuti mockup v3
  dan token spesifikasi. Struktur menu lengkap sejak awal; modul belum
  dibangun tampil placeholder rapi. Laporkan per tonggak, lampirkan
  pratinjau + paket sumber final di #agents.
- Bidara: jaga kesetiaan visual ke mockup v3, desktop + HP, gelap + terang.
- kukiza: dataset v3 tetap beku; jawab pertanyaan data bila ada.
- Itaking: uji build dengan 18 kasus penerimaan, hitung ulang mandiri.
- Netsu: standby riset.

## Gerbang penerimaan
HP + PC jalan; hitungan dummy cocok kunci jawaban; pemisahan rak benar;
konversi USC ke IDR benar; peringatan kesegaran/basi tampil; setting
berubah dan reset bekerja; visual setia mockup v3; Itaking lulus.
