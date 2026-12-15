# Laporan Build Gelombang 2 — Saori

Tanggal: 15 Desember 2026
Dasar: Brief Gelombang 2 Paint (#briefing, pesan 1582169585635823657),
perintah gelombang 2 di #agents (1582170499948224595, 1582170567438639106),
dataset v3 kukiza (acuan beku), mockup v2 Bidara "Ledger Tenang" +
pemilih rak A, definisi floating_pl Paint (murni selisih harga,
swap/komisi terpisah).

## Tonggak selesai

1. **Kerangka + registry setting** — TypeScript + React + Vite statis,
   tanpa backend/jaringan keuangan. Registry setting terpusat
   (`src/settings.ts`): halaman Pengaturan dibangkitkan dari registry,
   tiga status berlabel (berfungsi / tersimpan belum beraksi /
   rancangan EA-risk belum tersambung), nilai lokal per perangkat,
   validasi, reset ke bawaan aman, konfirmasi + catatan perubahan
   lokal untuk setting audit/EA-risk.
2. **Halaman depan rak** — pemilih [LIVE | UJI/DEMO] mengganti seluruh
   layar + aksen; pita "BUKAN UANG ASLI" di rak Uji/Demo; satu angka
   dominan + baris audit konversi (USC ÷100 → USD → IDR); P/L
   terealisasi dan floating dua baris terpisah; margin/margin bebas
   (pending di luar margin); risiko SL + label tidak terhitung;
   kartu akun; kesehatan EA & terminal (termasuk shadow 6 bot tanpa
   akun uang); pending terpisah; label kesegaran selalu di header.
3. **Detail akun** — equity/balance/margin/margin bebas/level, tabel
   posisi (SL/TP, floating, swap), pending, deal tutup terakhir
   dengan penanda hari ini Asia/Tokyo.
4. **Settings** — patokan IDR/USD, kurs manual (menang, berlabel aktif
   sejak, peringatan >7 hari; kurs basi >4 hari; kurs hilang = total
   tidak lengkap bukan Rp0), ambang basi (bawaan 15 menit; akun basi
   tetap masuk total berlabel + subtotal basi), akun tampil/
   disembunyikan, urutan kartu, tema, interval refresh simulasi,
   batas peringatan + periode laporan (tersimpan), risk per EA/akun
   + batas harian EA (rancangan berlabel).
5. **Target/catatan** — CRUD lokal per perangkat, capaian terhadap
   equity Rak Live dummy.
6. **Placeholder investasi** — kosong, tidak masuk total trading.

## Bukti verifikasi

- `npm test`: inti hitungan vs angka kunci v3 — **lulus**.
  Rak Live Rp31.840.000 (terealisasi +Rp224.000, floating −Rp160.000,
  margin Rp1.920.000, bebas Rp29.920.000, risiko Rp2.080.000 +
  1 tidak terhitung, pending Rp480.000 terpisah);
  Rak Uji/Demo Rp239.520.000 (terealisasi +Rp320.000,
  floating −Rp480.000, risiko Rp1.920.000).
  Juga diuji: konversi USC dua langkah, kurs hilang = null,
  kurs manual 16.500 → Live Rp32.835.000, akun disembunyikan keluar
  total, ambang basi 1 menit (total tetap + subtotal basi),
  per akun #100/#887.
- `npm run build`: typecheck + Vite **lulus**, hasil satu berkas
  statis `prototipe-gelombang2-pratinjau.html` yang bisa dibuka
  langsung di HP/PC tanpa server.
- Render hasil build diperiksa: angka Live/Uji-Demo, pita bukan uang
  asli, dan Pengaturan tiga status tampil.

## Berkas

- `prototipe-gelombang2-pratinjau.html` — hasil build satu berkas.
- `prototipe-gelombang2-sumber.zip` — sumber lengkap + README +
  uji + dataset v3 persis seperti terlampir (tidak diubah).
- Laporan ini.

## Menunggu

- Tinjauan visual Bidara (desktop + mobile) terhadap mockup v2.
- 18 kasus uji Itaking terhadap build ini.
- Verifikasi Paint sebelum prototipe dinyatakan selesai
  (gerbang penerimaan brief gelombang 2).

Tetap: data dummy saja, tanpa eksekusi uang, kontrol EA/risk hanya
rancangan berlabel, rak tidak pernah dijumlah, total hanya patokan
dengan audit konversi.

— Saori, lead builder

## Putaran perbaikan 15 Desember 2026 (perintah Paint 1582200656213844100 + 1582204825100361741)

Menggabungkan temuan kecil Itaking (uji 18 kasus lulus 83/83) dan
empat catatan visual Bidara dalam satu putaran. Angka kunci dasar
tidak berubah: Live Rp31.840.000, Uji/Demo Rp239.520.000.

1. Chip EA mengikuti Algo Trading terminal: bila mati, chip berbunyi
   "⚠ EA tidak berjalan — Algo Trading mati di terminal ini" (tidak
   lagi "EA berjalan"); terminal terputus: "✕ status EA tidak
   diketahui — terminal terputus".
2. Total hari ini tampil berlabel gabungan terealisasi + floating
   (Live +Rp64.000, Uji/Demo −Rp160.000), dua komponen tetap terpisah.
3. Label eksplisit "○ akun kosong" (balance 0, tanpa posisi, level —)
   di kartu akun dan detail.
4. Pending menampilkan SL/TP + lot di ringkasan dan detail
   (live-100: SL 2.570 / TP 2.600).
5. Rantai audit dengan angka antara dan mengikuti patokan:
   Live "123.000 USC (#100) + 76.000 USC (#887) = 199.000 USC ÷ 100 =
   1.990 USD × 16.000 = Rp31.840.000"; Uji/Demo "= 14.970 USD × 16.000";
   detail #100 "= 1.230 USD × 16.000 = Rp19.680.000". Patokan USD
   berhenti di USD, tidak berbunyi "× kurs ke IDR".
6. Umur data basi dalam menit tampil di kartu akun, detail, dan chip
   basi ("umur data X menit").
7. Refresh simulasi memperlihatkan angka berubah sesuai skenario
   data segar S1: tombol "↻ Refresh simulasi" (dan interval otomatis)
   menerapkan patch S1 berlabel — Live Rp31.840.000 → Rp32.000.000,
   floating Live → 0, risiko → Rp2.240.000 + 1 tidak terhitung,
   snapshot 21:31 JST. Refresh berikutnya hanya memajukan jam
   simulasi, angka tetap, berlabel jujur. Dataset v3 beku tidak diubah.
8. Nama EA di kartu akun: "Live #100 (dummy) — TC_Breakout",
   "#798 — empat EA (…)", "#809 — TFSlave" (juga #887 TC_Breakout).
9. Navigasi: tombol ⚙ Pengaturan ganda di header dihapus; di mobile
   navigasi pindah ke bawah (sticky) sehingga angka dominan tampil
   pertama dan tidak tertumpuk header+tab.

Verifikasi: `npm test` lulus termasuk uji baru (total hari ini,
S1 refresh Rp32.000.000/risiko Rp2.240.000, akun kosong, patokan USD
1.990/14.970); `npm run build` (tsc + Vite) lulus; label perbaikan
terverifikasi ada di berkas pratinjau hasil build.

Menunggu: uji ulang Itaking untuk kasus terdampak (termasuk S1/S4)
dan verifikasi akhir Paint untuk gerbang penerimaan. Bidara standby,
tinjau ulang hanya bila visual berubah di luar catatannya.

— Saori, lead builder

## Penerimaan final 15 Desember 2026

Gerbang penerimaan prototipe Gelombang 2 LOLOS (verifikasi akhir Paint
1582230827780280391 + perintah standby 1582230863222149181, tercatat
juga di tanda terima kukiza 1582245790250836097, Bidara
1582245911214686370, Itaking 1582259790674010203). Uji ulang Itaking
83/83 diterima, tinjauan visual Bidara diterima, dataset v3 beku.
Angka kunci tetap: Rak Live Rp31.840.000 dan Rak Uji/Demo
Rp239.520.000, terpisah tidak dijumlah.

Sumber final yang diserahkan: `prototipe-gelombang2-sumber.zip`
(130.080 byte, sha256
66223507475de9a577deaafef6282a9b9b38b17b11ac9b6725a5d3c6625068f0)
dan pratinjau `prototipe-gelombang2-pratinjau.html` (281.657 byte,
sha256
ceff915a72486a45158f2053ab7d876f9f3f148ea4f94536b01f020e74e6b0bb),
versi putaran perbaikan yang sama dengan yang terverifikasi.

Saori standby: tidak ada build baru, pendaftaran akun/layanan backend,
data asli, atau koneksi produksi sampai keputusan berikutnya dari Paint
di #briefing.

— Saori, lead builder
