# Finance Management Dashboard — Blueprint Fase 1
Tanggal: 2026-12-14
Status: DISETUJUI yo 2026-12-14 malam — lanjut ke brief tim; build tampilan menunggu rencana tampilan disetujui yo
Sumber: FASE0-INTERVIEW.md (jawaban yo sendiri; usulan Paint ditandai [USULAN])

## 1. Maksud dan kenapa
Yo ingin mudah memantau semua urusan keuangannya dalam satu ruang, dan kalau perlu bisa mengatur langsung dari ruang yang sama. Berhasil artinya memantau dan mengatur semuanya jadi lebih mudah — bukan tampilan yang bagus tapi merepotkan.

## 2. Tujuan, bukan-tujuan, anti-tujuan
**Tujuan**
- Satu ruang pantau + atur: trading dulu, investasi ETF pasar Amerika menyusul, jangka panjang hampir semua kategori keuangan (bank, e-wallet, tunai, saham, reksa dana, crypto, emas fisik, piutang/utang, gaji/pengeluaran, target tabungan).
- Mengatur = (1) data, target, catatan dan (2) operasional EA/risk.
- HP dan PC sama penting; responsif dua-duanya sejak awal.
- Total gabungan dalam IDR; platform fleksibel soal settingan secara umum.
- Kesegaran data: target mendekati real-time; awalan jeda detik sampai menit diterima.

**Bukan tujuan (versi pertama)**
- Eksekusi uang: tidak ada order, transfer, atau withdraw dari dashboard.
- Modul investasi penuh dan kategori keuangan lain: dirancang siap, dibangun menyusul.
- Mengganti terminal MT5, aplikasi TF, atau aplikasi broker/bank.

**Anti-tujuan — kalau ini terjadi, proyek dianggap gagal**
- Kebocoran data keuangan yo.
- Beban input manual terus-menerus.
- [USULAN Paint] Angka yang bohong: uang demo tercampur uang asli dalam satu total, mata uang tercampur tanpa konversi, atau data basi tampil seperti data sekarang.

## 3. Cara membangun yang dipilih
- **Cara A — DIPILIH yo 2026-12-14:** prototipe dulu dengan data dummy yang strukturnya persis data asli, dibangun tim Bakasuki; yo mengoreksi tampilan dan alur di HP + PC; sesudah bentuknya benar, baru disambungkan ke data asli di tempat private (VPS sekarang, siap pindah ke PC server rencana awal tahun yo).
- Cara B — ditolak untuk awalan: langsung bangun di VPS private dengan data MT5 asli. Nyata lebih cepat, tapi hosting/keamanan/migrasi jadi beban sejak hari pertama padahal desain belum terbukti.
- Rumah data spreadsheet/cloud publik — ditolak: bertabrakan dengan dua anti-tujuan.
- Aturan data dummy vs asli (yo): fleksibel, proyek tidak boleh tersendat. Bawaan dummy berstruktur persis asli; data asli hanya bila dummy terbukti menghambat, sebatas yang dibutuhkan.

## 4. Ruang lingkup prototipe versi pertama (trading)
Halaman depan trading, urutan [USULAN Paint, yo belum menentukan urutan]:
1. **Rak Live (uang asli):** total equity live dalam IDR (dengan nilai asli USC tetap terlihat), posisi terbuka, untung/rugi hari ini, risiko yang sedang terbuka, kesehatan EA dan terminal.
2. **Rak Uji/Demo (terpisah, tidak masuk total):** forward test #798, demo TF #809, bot analis shadow — masing-masing dengan status kesehatannya.
3. **Label kesegaran:** jam data terakhir selalu terlihat; peringatan jelas bila data basi.
4. **Halaman Pengaturan** (lihat bagian 6).
5. **Kerangka modul Investasi:** ruang kosong yang siap untuk ETF Amerika mulai dari nol (watchlist/holding kosong), tanpa memaksa pilihan platform yo.

Di luar prototipe: kontrol operasional EA/risk yang benar-benar mengubah sistem berjalan. Di prototipe, kontrol itu tampil sebagai rancangan antarmuka dengan pagar persetujuan dan catatan perubahan, belum tersambung ke EA live. [USULAN Paint: penyambungan kontrol operasional adalah tahap tersendiri sesudah pantauan terbukti benar.]

## 5. Aturan angka dan mata uang
- Tiap akun selalu tampil dalam mata uang aslinya dengan label jelas. Akun live berlabel USC; konversi 100 USC = 1 USD selalu sebelum konversi ke mata uang patokan.
- Total gabungan hanya menjumlah nilai yang sudah dikonversi ke mata uang patokan (bawaan IDR). Tidak pernah menjumlah angka mentah beda mata uang.
- Rak Live dan Rak Uji/Demo tidak pernah dijumlah bersama.
- Setiap angka turunan (total, P/L hari ini, risiko terbuka) harus bisa ditelusuri ke angka sumbernya; QA mencocokkan hitungan prototipe terhadap data dummy yang diketahui jawabannya.
- Definisi yang harus dikunci di brief build, bukan ditebak builder: batas "hari ini" (zona waktu), rumus risiko terbuka, dan perlakuan posisi tanpa SL/TP dalam risiko terbuka. [USULAN Paint: hari mengikuti Asia/Tokyo; risiko terbuka dihitung dari jarak ke SL; posisi tanpa SL/TP ditandai peringatan, bukan dianggap risiko nol.]

## 6. Setting fleksibel
Prinsip yo: platform fleksibel soal settingan, dan daftar setting mudah ditambah di tengah pengembangan tanpa membongkar platform.
- Arsitektur: daftar setting terpusat (registry). Menambah setting baru = menambah satu entri (nama, kelompok, tipe, bawaan aman, validasi), halaman Pengaturan menampilkannya otomatis.
- Setting awal (contoh Paint yang diterima yo): mata uang patokan dan kurs (otomatis + timpa manual), akun tampil/disembunyikan, urutan kartu halaman depan, batas peringatan, risk dan batas harian EA, periode laporan, tema tampilan, interval refresh.
- Pagar: kelompok setting rapi dengan label pendek, bawaan aman, reset ke bawaan, validasi nilai tidak masuk akal, dan catatan perubahan untuk setting operasional.
- Setting yang mengubah perilaku uang asli tidak berlaku diam-diam: perlu konfirmasi eksplisit dan tercatat.

## 7. Data: bentuk dummy yang meniru asli
Prototipe memakai data dummy dengan struktur yang sama dengan data asli MT5 yang sudah mengalir lewat probe read-only: terminal, akun (label tersamar, mata uang, balance, equity, margin), posisi terbuka (simbol, arah, lot, harga buka, SL, TP, P/L berjalan, magic), order pending, deal tutup terakhir, status koneksi dan Algo Trading, serta cap waktu data.
- Bentuk ini adalah kontrak data: prototipe, penyambungan data asli, dan migrasi VPS ke PC server memakai bentuk yang sama, hanya sumbernya yang berganti.
- Tidak ada password broker/bank di mana pun dalam sistem ini. Sumber data asli direncanakan dari jalur read-only yang sudah ada.
- Data dummy tidak boleh menyerupai saldo asli yo; angka karangan yang jelas karangan.

## 8. Tampilan
- Responsif HP + PC sama penting; huruf nyaman dibaca (isi kartu/tabel minimal ±14-15px, sesuai aturan yo).
- Status ditunjukkan dengan ikon + teks, tidak pernah warna saja. Label pendek, bukan deskripsi panjang. Satu header, kontrol sejajar, setting terkelompok rapi.
- Rencana palette/font/layout diajukan ke yo sebelum build tampilan (frontend-design + ui-ux-pro-max + design-references), menghindari desain generik.
- Nama platform dan judul adalah pilihan yo.

## 9. Peran tim dan alur kerja
Fase 0-1 dengan Paint. Build diserahkan ke tim Bakasuki, Paint mengoordinasi dan memverifikasi, keputusan akhir tetap yo:
- Saori: lead builder prototipe.
- kukiza: data dummy dan kebenaran hitungan.
- Bidara: desain UI/UX.
- Itaking: QA dan validasi angka terhadap data dummy yang diketahui.
- Netsu: riset pendukung bila dibutuhkan.
- Paint: brief, integrasi, verifikasi, laporan ke yo. Di depan tim, Paint adalah atasan tunggal; persetujuan yo disampaikan sebagai keputusan Paint.
- Brief disampaikan manual per agen seperti pola yang sudah berjalan; Drive adalah arsip cadangan. Data asli tidak beredar ke tim kecuali aturan dummy-vs-asli di bagian 3 terpicu.

## 10. Gerbang dan bukti selesai
1. Blueprint ini disetujui yo. Tanpa itu, tidak ada coding.
2. Rencana tampilan disetujui yo sebelum build tampilan.
3. Prototipe selesai bila: halaman trading dan Pengaturan berjalan di HP + PC, hitungan cocok dengan data dummy, rak Live/Uji terpisah, konversi USC ke IDR benar, label kesegaran dan peringatan basi bekerja, setting awal bisa diubah dan direset.
4. Sesudah prototipe disetujui yo, tahap berikutnya direncanakan terpisah: penyambungan data asli private, lalu kontrol operasional bertahap, lalu modul investasi.

## 11. Yang sengaja diserahkan ke builder
Pilihan teknologi prototipe, struktur file, dan rincian komponen, selama memenuhi: responsif, registry setting, kontrak data bagian 7, dan tidak ada data asli/panggilan jaringan ke layanan keuangan dalam prototipe. Builder mengusulkan teknologinya dalam brief balasan sebelum coding.

## 12. Terbuka, tidak menghalangi prototipe
- Platform ETF final dan kandidatnya (riset yo).
- Rincian kategori jangka panjang mana saja yang benar-benar masuk.
- Cara input data di luar trading, diputuskan saat modulnya dibangun, dengan prinsip otomatis dulu dan manual seminimal mungkin.
- Rumah produksi final: VPS sekarang vs PC server awal tahun; kontrak data dibuat portabel untuk keduanya.

## 13. Revisi dari pemeriksaan builder (2026-12-14)
Pemeriksa terpisah mengajukan 10 pertanyaan. Yang bisa diputuskan Paint sudah dikunci di bawah sebagai keputusan Paint; yang hanya bisa dijawab yo dibawa ke yo sebelum persetujuan blueprint.

**Status usulan:** semua item [USULAN Paint] dalam dokumen ini menjadi keputusan terkunci bila yo menyetujui blueprint ini. Bila yo mengoreksi satu item, koreksi itu yang berlaku dan dokumen diperbarui sebelum build.

**Definisi angka (keputusan Paint):**
- P/L hari ini ditampilkan dalam dua baris yang tidak dicampur diam-diam: terealisasi hari ini (deal tutup pada tanggal Asia/Tokyo berjalan, termasuk swap dan komisi bila field-nya ada) dan floating saat ini. Total hari ini = keduanya, berlabel jelas. Deposit/withdraw tidak dihitung sebagai P/L.
- Risiko terbuka = jumlah kerugian bila semua SL posisi terbuka kena, dihitung per posisi dari jarak harga ke SL memakai tick_size dan tick_value simbol itu. Posisi tanpa SL tidak dianggap risiko nol: ditandai peringatan dan dikeluarkan dari total risiko dengan label "tidak terhitung".
- IDR ditampilkan tanpa desimal; mata uang asli mengikuti presisi akunnya. Pembulatan hanya di tampilan, hitungan memakai nilai penuh.

**Kontrak data (keputusan Paint):** skema dummy wajib memuat, dengan tipe dan satuan eksplisit di brief build: cap waktu ISO 8601 dengan zona waktu; terminal (id, label, terhubung, Algo Trading, error terakhir); akun (label tersamar, rak Live/Uji, mata uang, balance, equity, margin, margin bebas); EA (nama, magic, akun pemilik, status terpasang, tick/heartbeat terakhir, error terakhir); posisi (tiket dummy, simbol, arah, lot, harga buka, harga kini, SL, TP, swap, P/L floating, magic, tick_size, tick_value); order pending (jenis, harga, SL, TP, kedaluwarsa); deal tutup (waktu, simbol, arah, lot, profit, swap, komisi, magic). Nilai kosong dinyatakan eksplisit, bukan nol yang menyamar.

**Inventaris dummy (keputusan Paint):** meniru struktur nyata tanpa saldo asli — Live #100 dan #887 masing-masing satu EA TC_Breakout; forward test #798 dengan empat EA; demo TF #809 dengan TFSlave; terminal analis shadow dengan enam bot. Kesehatan ditampilkan per terminal dan per EA.

**Halaman prototipe (keputusan Paint):** halaman depan trading, rincian per akun (posisi, pending, deal tutup terakhir), Pengaturan, kerangka Investasi, dan target/catatan sederhana yang bisa ditambah/diubah/dihapus secara lokal. Grafik riwayat equity belum masuk prototipe; snapshot historis dirancang di tahap data asli.

**Setting berfungsi vs rancangan (keputusan Paint):** berfungsi penuh di prototipe — mata uang patokan, kurs manual, akun tampil/disembunyikan, urutan kartu, tema, interval refresh simulasi, ambang basi. Tersimpan tapi belum beraksi — batas peringatan dan periode laporan. Rancangan berlabel jelas, belum tersambung ke EA — risk per EA/akun dan batas harian, lengkap dengan konfirmasi dan catatan perubahan lokal. Kurs "otomatis" di prototipe disimulasikan dari data dummy bercap waktu, tanpa panggilan jaringan; timpa manual selalu menang dan kurs basi diberi peringatan.

**Skenario dummy wajib untuk penerimaan:** data segar yang berubah saat refresh; data basi; terminal terputus; Algo Trading mati; tidak ada posisi; posisi tanpa SL/TP; P/L negatif; akun demo disembunyikan lewat setting; kurs ditimpa manual; setting direset ke bawaan.

**Keputusan yo 2026-12-14 malam:**
- Setting prototipe lokal per perangkat dulu; sinkronisasi penuh di tahap produksi private.
- Prototipe versi desktop dulu tidak apa-apa, dengan syarat komponen pembangunnya harus siap tampilan mobile/responsif sejak awal. HP + PC sama penting tetap berlaku untuk platform final; urutan peninjauan prototipe saja yang desktop dulu.
- Kerangka Investasi: placeholder kosong saja di prototipe, tanpa watchlist manual.
