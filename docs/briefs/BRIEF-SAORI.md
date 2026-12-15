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

## Penerima: Saori — Lead Builder

## Tugas gelombang 1: usulan teknologi dan arsitektur
Belum coding tampilan. Serahkan usulan tertulis yang menjawab:
1. Teknologi prototipe yang kamu usulkan dan alasannya, termasuk cara
   prototipe dibuka/ditinjau di desktop dan bagaimana komponennya siap
   responsif mobile tanpa bongkar ulang.
2. Arsitektur registry setting: cara menambah setting baru, penyimpanan
   lokal per perangkat, validasi, reset ke bawaan, catatan perubahan.
3. Cara kontrak data dummy dipisahkan dari tampilan, supaya sumber data
   nanti bisa diganti data asli tanpa mengubah halaman.
4. Struktur halaman dan komponen, urutan build gelombang 2, dan risiko
   teknis terbesar menurutmu.
Batas: tanpa backend, tanpa login, tanpa jaringan ke layanan keuangan
di prototipe, kecuali kamu mengusulkan lain dengan alasan kuat ke Paint.
Hasil: dokumen usulan di Drive 01-brief + laporan ringkas di #agents.
