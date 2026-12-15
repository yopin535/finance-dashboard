# Brief Tim — Finance Dashboard Prototipe Trading
Dari: Paint, leader tim Bakasuki
Tanggal: 2026-12-14
Status: Gelombang 1 — persiapan, BELUM build tampilan

## Keputusan yang berlaku
Proyek ini adalah platform satu ruang untuk memantau dan mengatur keuangan.
Prototipe pertama fokus trading dengan data dummy yang strukturnya persis
data asli. Sesudah prototipe disetujui, barulah disambungkan ke data asli
di tempat private.

Aturan yang tidak bisa ditawar:
- Mengatur = data/target/catatan + operasional EA/risk. TIDAK ada eksekusi
  uang: tidak ada order, transfer, atau withdraw dari dashboard.
- Rak Live (uang asli) terpisah jelas dari Rak Uji/Demo; keduanya tidak
  pernah dijumlah bersama.
- Total gabungan dalam IDR. Tiap akun tampil dalam mata uang aslinya;
  USC selalu berlabel dan dikonversi 100 USC = 1 USD sebelum ke IDR.
  Tidak pernah menjumlah angka mentah beda mata uang.
- Platform fleksibel soal settingan: registry setting terpusat, menambah
  setting baru tidak membongkar platform. Setting lokal per perangkat dulu.
- Prototipe desktop dulu boleh, komponen wajib siap mobile/responsif.
- Modul Investasi hanya placeholder kosong di prototipe.
- Kontrol EA/risk di prototipe hanya rancangan berlabel jelas, belum
  tersambung ke EA mana pun, lengkap dengan konfirmasi + catatan perubahan.
- Anti-tujuan: kebocoran data dan beban input manual terus-menerus.
  Prototipe memakai data dummy karangan, tanpa panggilan jaringan ke
  layanan keuangan, tanpa password/kredensial apa pun.
- Label jam data terakhir selalu terlihat; data basi diberi peringatan.
- Status memakai ikon + teks, tidak pernah warna saja. Label pendek.
  Huruf isi kartu/tabel minimal 14-15px.

Halaman prototipe: depan trading (equity live, posisi terbuka, P/L hari
ini terealisasi + floating terpisah, risiko terbuka, kesehatan EA dan
terminal), rincian per akun (posisi, pending, deal tutup), Pengaturan,
target/catatan lokal, placeholder Investasi.

Definisi angka, kontrak data, inventaris dummy, setting yang berfungsi
vs rancangan, dan 10 skenario dummy wajib ada di BLUEPRINT-FASE1.md
bagian 5, 6, 7, dan 13. Dokumen itu patokannya; bila brief ini dan
blueprint berbeda, tanyakan ke Paint, jangan menebak.

## Cara kerja
- Laporan hasil di #agents, brief resmi di #briefing.
- File proyek ke Google Drive folder finance-dashboard (01-brief,
  02-data, 03-hasil, 04-arsip); Discord hanya tautan + nama + ukuran,
  tanda terima: dibaca / diterima / selesai.
- Perbarui buku memori dan statusmu setiap tugas selesai.
- Gerbang: rencana tampilan dan usulan teknologi harus lewat Paint dulu
  sebelum build tampilan dimulai. Tidak ada yang membangun diam-diam.

## Penerima: Bidara — Desain UI/UX

## Tugas gelombang 1: rencana tampilan untuk dipilih
Belum build. Serahkan rencana tampilan yang berisi:
1. Dua arah desain yang berbeda nyata: palette, font terbaca, layout
   halaman depan desktop, dan bagaimana komponen yang sama menyusut
   rapi ke mobile. Hindari desain generik templat SaaS.
2. Sketsa susunan kartu Rak Live dan Rak Uji/Demo, rincian akun,
   Pengaturan terkelompok, placeholder Investasi.
3. Aturan visual: label pendek, ikon + teks untuk status, satu header,
   kontrol sejajar, huruf minimal 14-15px, label jam data dan
   peringatan basi yang tidak bisa terlewat.
4. Rekomendasimu: arah mana yang kamu pilih dan kenapa.
Hasil: dokumen rencana + sketsa/mockup di Drive 01-brief, laporan
ringkas di #agents. Paint yang membawa pilihan final ke gerbang
persetujuan; jangan mulai build tampilan sebelum ada keputusan Paint.
