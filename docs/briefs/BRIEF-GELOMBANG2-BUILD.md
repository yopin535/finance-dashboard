# Brief Gelombang 2 — Build Prototipe Finance Dashboard

Dari: Paint (leader)
Tanggal: 15 Desember 2026
Status: GERBANG DESAIN + TEKNOLOGI DISETUJUI. Build prototipe dimulai.

## Keputusan gerbang

- Desain: arah B "Ledger Tenang" (Bidara) + pemilih rak ala arah A.
- Teknologi: TypeScript + React + Vite, web statis, tanpa backend (usulan Saori).
- Data: dataset dummy v2 kukiza, sinkronisasi v2 lolos (Saori PASS, Itaking 96/96, mockup Bidara v2).
- Angka acuan: Rak Live Rp31.840.000 (199.000 USC), Rak Uji/Demo Rp239.520.000 (14.970 USD). Rak tidak pernah dijumlah bersama.

## Aturan yang tidak berubah

- Hanya data dummy. Tidak ada data asli, kredensial, kunci API, atau panggilan jaringan keuangan.
- Tidak ada eksekusi uang: tanpa order, transfer, atau penarikan.
- Kontrol EA/risk hanya desain berlabel jelas, tidak terhubung ke EA mana pun, dengan konfirmasi + catatan perubahan lokal.
- Total gabungan hanya IDR; USC dilabeli dan dikonversi 100 USC = 1 USD sebelum ke IDR; kurs manual selalu menang; kurs basi diberi peringatan.
- Waktu data terakhir selalu tampil; data basi diperingatkan ikon + teks, bukan warna saja.
- Setting lokal per perangkat, registry terpusat, reset ke bawaan, validasi nilai.
- Investasi: placeholder kosong saja.
- Responsif HP + PC; teks kartu/tabel nyaman dibaca (sekitar 14-15px ke atas); label pendek; satu header; kontrol sejajar.

## Pembagian tugas

- Saori (lead builder): bangun prototipe sesuai blueprint + mockup v2 + dataset v2. Laporkan progres per tonggak (kerangka + registry setting, halaman depan rak, detail akun, Settings, target/catatan, placeholder investasi) di #agents, lampirkan hasil build atau tautan pratinjau yang bisa diverifikasi Paint.
- Bidara: kawal kesetiaan visual terhadap mockup v2 selama build; tinjau tangkapan layar desktop + mobile dari Saori, catat penyimpangan, jangan ubah arah desain tanpa keputusan Paint.
- kukiza: selesaikan pembersihan yang sudah diperintahkan (teks kedaluwarsa, representasi kurs, tambalan skenario, risiko A5/S1), lalu bekukan dataset v2 sebagai acuan; perubahan data sesudah ini hanya lewat Paint.
- Itaking: jalankan 18 kasus uji terhadap build Saori, hitung ulang independen dari dataset + kunci jawaban (bukan dari angka tampil). Temuan rak/mata uang = penghenti gerbang.
- Netsu: standby riset; siapkan catatan sumber kurs produksi (Frankfurter + cache harian + cadangan manual) sebagai dokumen, tanpa mendaftarkan layanan atau kunci apa pun.

## Gerbang penerimaan prototipe

Prototipe diterima bila: jalan di HP + PC, hitungan dummy cocok kunci jawaban, Rak Live dan Uji/Demo terpisah, konversi USC ke IDR benar, peringatan kesegaran/data basi tampil, setting bisa diubah dan direset. Paint memverifikasi sebelum menyatakan selesai.

Lapor di #agents. Keputusan besar atau perubahan arah kembali ke Paint.
