# Spesifikasi Template — Arah Fianz

Pelengkap BRIEF-BIDARA-MOCKUP-FIANZ.md. Nilai warna hasil sampling piksel
dari berkas referensi (keyakinan tinggi untuk isian solid); ukuran dan
nama font perkiraan visual karena panel inspect tidak terbuka tanpa masuk.
Tujuannya semirip mungkin dengan templatenya, dengan penyesuaian trading
yang sudah dikunci di brief mockup.

## Palet warna (token)
Mode gelap:
- bg: #111112
- surface (sidebar, header, kartu): #18181A
- surface-2 (kartu grafik): #161618
- surface-3 (baris bersarang, lingkaran ikon header): #1E1E25
- track progres: #464648
- teks utama: #FFFFFF; teks redup: #8C8C8C

Mode terang:
- bg: #F5F5F5
- surface: #FFFFFF
- surface-3 (panel daftar, baris bersarang): #F8F9FA
- kartu hero gelap: #1C1926
- teks utama: #16161A; teks redup: #8C8C8C
- garis rambut: #ECECEC

Violet (warna utama):
- primary (tombol utama, teks/garis tombol outline): #6E39FF
- primary-gelap (kartu KPI utama + pil nav aktif mode gelap): #6434E8
- primary-terang (kartu KPI utama mode terang): #8B61FF
- batang grafik violet: #7B4BFF
- chip gelap: latar #3D1F8C, teks #9E7AFF
- tint terang: #EDF5FF

Aksen status (sistem kita, selaras referensi):
- peringatan/amber: #FDB022 (batang grafik #E8A933)
- negatif/merah: #DC3D32
- abu grafik: #BCBCBC; hitam grafik: #2D2D2F
- positif/hijau dan info/biru: pilih turunan yang selaras saturasinya;
  jangan ambil warna merek dari ikon transaksi referensi sebagai token.

Kartu KPI utama isian violet solid (pola sangat halus), bukan gradasi kuat.
Kartu saldo datar mengikuti surface. Kartu tanpa garis tepi terhadap latar;
pemisahan lewat beda permukaan. Bayangan mode terang nyaris tidak ada;
maksimal 0 2px 12px rgba(0,0,0,0.04).

## Tipografi
- Font: sans geometris/humanis, paling dekat Plus Jakarta Sans
  (alternatif Poppins). Nama font referensi belum terkonfirmasi;
  pakai Plus Jakarta Sans, angka tabular untuk semua nilai uang.
- Angka KPI: 40px semibold (600)
- Judul hero: 36px semibold, line-height 40–44px
- Judul bagian: 24px medium (500)
- Label kartu: 14–16px medium
- Label nav sidebar: 16px medium; label grup menu 14–16px redup
- Daftar/tabel: nama 14–16px medium, tanggal 12–14px redup,
  nominal 14px semibold (isi tabel jangan di bawah ±14px)
- Chip delta: 12px medium; tombol 14px medium

## Geometri dan jarak
- Frame desktop acuan 1440px; padding luar 24px
- Sidebar ±240px, panel membulat penuh tinggi
- Jarak sidebar–konten dan antar kartu 20–24px
- Bilah header ±92–96px
- Kartu KPI ±330×200px; kartu saldo kolom kanan ±420px
- Padding dalam kartu: kiri/kanan 24px, atas ±32px
- Baris bersarang ±50px, jarak antar baris 6–8px
- Radius: kartu besar 16–20px; sidebar 20–24px; baris/kartu bersarang 12px;
  tombol 10–12px (tinggi 48–52px); chip, pil, bar progres, wadah ikon
  membulat penuh; item nav aktif radius 8px, tinggi ±40px

## Ikon
- Gaya garis (outline), ujung membulat, ketebalan 1.5–2px, glif ±20px
  di sidebar dan header. Satu keluarga ikon konsisten (mis. Lucide).
- Nav aktif: ikon putih terisi di atas pil violet; tidak aktif: garis abu redup.
- Wadah: lingkaran 36–48px (gelap #1E1E25; terang #F8F9FA/putih).
  Panah kartu KPI utama: lingkaran putih, panah violet.
- Logo merek di baris transaksi: tanda terisi kecil dalam wadah
  kotak-membulat/lingkaran 36–40px.

## Komponen baku (dipakai ulang, bukan digambar ulang per halaman)
Sidebar berkelompok + badge; header (cari, notifikasi, profil);
kartu KPI (violet dan netral); kartu ringkasan akun + bar batas;
ubin grid berulang (target/EA); panel grafik; daftar terakhir;
tabel + filter pil + chip status; tombol utama/outline; chip delta;
keadaan kosong, error, terputus, data basi (ikon + teks).
Semua nilai di atas menjadi token bernama (warna, jarak, radius,
tipografi) supaya perubahan cukup dari satu tempat dan mode
gelap/terang strukturnya identik.

## Penyesuaian yang tetap berlaku
Pemisahan rak Live vs Uji/Demo lebih tegas dari referensi; grafik P/L
akurat (sumbu, garis nol, negatif di bawah nol, tooltip presisi);
untung/rugi tanda +/− dan label, bukan warna saja; HP angka penting
tetap terlihat; format angka konsisten; waktu data terakhir dan
peringatan basi selalu tampil. Rincian di brief mockup.
