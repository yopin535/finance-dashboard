# Rencana Uji Dummy Pengirim VPS + Layar Ringkasan

Untuk Bidara+Saori (perintah Paint #agents 1583595414886551632),
dijalankan pemilik di VPS + akun uji buatan. Semua angka dummy,
residu akhir wajib nol, tanpa data asli. Setiap langkah dicatat
hasilnya (lulus/gagal + bukti tanpa kredensial/isi keuangan
asli) sebelum lanjut; gagal di langkah mana pun = berhenti,
laporkan ke Paint, jangan lanjut ke data asli.

## Persiapan

1. Akun uji buatan pemilik + akun kedua buatan untuk cek
   lintas profil. Kredensial sinkron diterbitkan per rak
   (live dan uji_demo) lewat jalur aman yang sudah hidup,
   disimpan pemilik ke brankas VPS dengan
   `pasang.py --simpan-kredensial` sebagai akun layanan.
2. Config kedua rak menunjuk endpoint proyek pemilik dan
   `snapshot_path` absolut ke `MQL5\Files` terminal masing-
   masing rak (`...\MetaQuotes\Terminal\<id-terminal>\MQL5\Files\snapshot-<rak>.json`),
   bukan Common Files dan bukan nama berkas relatif.
   Uji pengetatan: jalur tanpa `Terminal\<id>`, memuat
   `..` sesudah `Files`, atau bersubfolder sesudah `Files`
   harus ditolak config sebelum pengirim jalan.
   Terminal/config live dan uji_demo terpisah; akun layanan
   pengirim punya ACL baca ke folder `MQL5\Files` terminal
   raknya. `pasang.py --cek` kedua rak: brankas terbaca, NTP
   terjangkau selisih jam ≤5 menit. Uji negatif config:
   salinan config produksi dengan Common Files atau jalur
   relatif wajib ditolak sebelum pengirim berjalan.
3. Layar: modul `layar/syncSummary.ts` terjahit ke tampilan
   Bidara, masuk sebagai akun uji. Keadaan awal kedua rak
   kosong berpanduan (bukan 0).

## Pengirim -> server -> layar

4. Tulis snapshot dummy rak uji_demo (angka contoh paket,
   source_ts segar) secara atomik ke berkas pada
   `snapshot_path` di `MQL5\Files` terminal uji_demo;
   jalankan
   `main.py --config config-uji-demo.json --sekali`.
   Harap: log `tersimpan`, antrean kosong, layar rak
   Uji/Demo menampilkan angka dummy persis, rak Live tetap
   kosong, label P/L hari ini (Asia/Jakarta), EA Sehat,
   umur data hitungan detik.
5. Jalankan `--sekali` lagi tanpa mengubah berkas snapshot.
   Harap: tidak ada kiriman baru (duplikat), layar tidak
   berubah, tidak ada baris ganda.
6. Ubah snapshot (ekuitas dummy lain, source_ts lebih baru),
   `--sekali`. Harap: layar berubah ke nilai baru dalam satu
   siklus; nilai lama tidak menimpa balik bila snapshot lama
   ditulis ulang (stale diakui, layar tetap nilai terbaru).
7. Ulangi langkah 4-6 rak live dengan angka dummy berbeda.
   Harap: kedua rak tampil terpisah persis angkanya masing-
   masing, tidak ada total gabungan di layar.
8. Snapshot rak live ditulis ke berkas rak uji_demo (rak
   salah). Harap: pembaca menolak (`snapshot_ditolak` di log
   siklus / tidak terkirim), layar tidak berubah.

## Basi, kesehatan, jam

9. Berhenti menulis snapshot >15 menit (atau source_ts dummy
   16 menit lalu pada akun uji). Harap: layar berlabel basi
   + umur data, nilai terakhir tetap tampil, bukan 0.
10. Detak EA dummy >10 menit lalu dengan status healthy di
    snapshot. Harap: layar EA Mati (tidak membeku sehat);
    detak dihapus/null -> Tidak diketahui.
11. pl_date dummy kemarin. Harap: label `P/L <tanggal>
    (Asia/Jakarta)`, bukan "hari ini".
12. Blokir UDP 123 keluar sementara (atau server NTP config
    diganti tak terjangkau pada salinan config uji). Harap:
    log `ntp_gagal_tidak_kirim`, tidak ada kiriman siklus
    itu, antrean utuh; pulihkan, siklus berikut terkirim
    dengan kunci idempotensi yang sama.

## Keamanan dan kegagalan

13. Cabut kredensial rak uji_demo di server, tulis snapshot
    segar, jalankan pengirim. Harap: berhenti total kode 2
    (401/403), tidak menghantam berulang, rak live tidak
    terpengaruh. Terbitkan ulang sesudahnya bila lanjut.
14. Masuk layar sebagai akun kedua buatan dan sebagai admin.
    Harap: nol baris ringkasan akun uji terlihat (RLS view),
    sama seperti bukti uji hidup Paint.
15. Periksa log pengirim + berkas antrean/state: izin/ACL
    hanya akun layanan; log tanpa kredensial dan tanpa isi
    keuangan; config tanpa rahasia; tidak ada kunci di
    .set EA/argumen proses/variabel lingkungan.

## Pembersihan residu nol

16. Hentikan kedua pengirim, cabut kredensial dummy kedua
    rak, hapus baris ringkasan dummy + antrean/state/snapshot
    dummy di VPS, kosongkan brankas dummy. Verifikasi:
    sync_summaries/sync_credentials/sync_rate_counters akun
    uji nol baris (atau sesuai catatan Paint), layar kembali
    kosong berpanduan.
17. Laporkan ke #agents: tiap langkah lulus/gagal, hash
    paket yang dipasang, residu nol. Data asli pertama tetap
    menunggu sisa JB tertutup tercatat + persetujuan
    terpisah Paint — rencana ini tidak mengizinkannya.
