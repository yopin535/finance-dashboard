# Brief Mockup Baru — Arah Fianz

Status: mockup saja, belum build. Desain Ledger Tenang digugurkan.
Referensi: Fianz — Financial Management Dashboard (Figma).
Angka tetap memakai dataset dummy v3 (Live Rp31.840.000; Uji/Demo Rp239.520.000; rak tidak pernah dijumlah).

## Struktur menu (lengkap sejak awal)
Ringkasan, Trading, Investasi, Kas & Bank, Utang & Piutang,
Pemasukan & Pengeluaran, Target, Laporan, Pengaturan, Profil.
Modul yang belum dibangun tampil sebagai placeholder kosong yang rapi.

## Diadopsi dari Fianz
- Sidebar kiri tetap, menu berkelompok, item aktif sangat jelas, badge hitungan.
- Konten dua kolom: kiri lebar angka utama, kanan ringkasan akun.
- Satu angka dominan per kartu, label kecil redup, chip perubahan dengan periode eksplisit.
- Jarak panel, radius, dan hierarki konsisten; mode gelap dan terang struktur identik.
- Grid ubin berulang pola sama; tabel dengan chip status konsisten dan filter pil.

## Disesuaikan ke trading
- Kartu pasangan ekuitas Live vs Uji/Demo dengan pemisahan lebih tegas dari Fianz:
  Live berlabel dan beraksen jelas, Demo netral; mode rak diulang di header,
  tabel posisi, dan konfirmasi. Rak tidak pernah tercampur atau dijumlah.
- Kolom kanan: ekuitas, saldo, P/L melayang, margin bebas, level margin.
  Bar batas harian menjadi batas rugi harian / pemakaian margin.
- Grid ubin menjadi kesehatan EA: nama EA, akun/simbol, status, P/L hari ini,
  drawdown, detak terakhir, progres ke batas risiko.
  Chip status: Berjalan, Jeda, Peringatan, Error, Terputus.
- Daftar terakhir menjadi posisi terbuka dan deal terakhir.
  Tabel penuh menjadi tabel posisi, filter rak/akun/simbol/EA/status/tanggal.
- Ruang kosong sidebar diisi pemilih rak, kesehatan koneksi, peringatan.

## Tidak ditiru
- Grafik dekoratif tanpa sumbu: grafik P/L wajib sumbu, garis nol, nilai negatif
  di bawah nol, kontrol rentang waktu, tooltip presisi.
- Kepadatan terlalu longgar: mode tabel lebih rapat untuk banyak posisi.
- HP satu gulungan panjang: P/L melayang, level margin, drawdown terburuk, dan
  error EA harus tetap terlihat (sticky / navigasi bawah).
- Format angka tidak konsisten; warna saja untuk untung/rugi
  (wajib tanda +/− dan label).
- Wajib ada: waktu data terakhir, peringatan data basi ikon + teks,
  keadaan kosong/error/terputus, Algo Trading mati.
- Teks isi kartu/tabel minimal ±14–15px, label pendek, satu header, kontrol sejajar.

## Keluaran
Mockup desktop + HP: Ringkasan, Trading, satu halaman modul placeholder,
Pengaturan. Lampirkan berkas mockup langsung di #agents untuk diverifikasi.
Jangan build ulang sebelum mockup disetujui.
