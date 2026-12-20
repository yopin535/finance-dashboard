# Paket Pengirim VPS + Layar Ringkasan — Saori

Menjawab perintah Paint #agents 1583595414886551632 sesudah uji
hidup sisi pemilik selesai data buatan residu nol (Edge/HMAC
10/10, lomba bersamaan tepat satu baris, baca lintas
profil/admin nol, pembatas laju terbukti di tabel DB):

1. **Saori lengkapi pengirim VPS** (transport HTTPS, pembaca
   snapshot, NTP, brankas kredensial) sebagai berkas siap
   pasang.
2. **Bidara+Saori sambungkan layar ringkasan ke view saat ini
   + rencana uji dummy** — bagian data Saori di `layar/`,
   kontrak props untuk tampilan Bidara, rencana di
   `rencana-uji-dummy.md`.

**Berkas siap pasang saja: Saori tidak memasang ke VPS mana
pun, tidak deploy, tanpa kunci asli, tanpa data asli.**
Pemasangan, penerbitan kredensial, dan uji dummy hidup
dilakukan pemilik; data asli pertama tetap menunggu sisa JB
tertutup tercatat + persetujuan terpisah Paint. Penilaian
preflight salinan skema adalah tugas Itaking, di luar paket ini.

## Isi pengirim (`pengirim/`, Python 3 stdlib saja)

- `sender.py` — inti antrean SQLite 0600 + HMAC per rak dari
  paket jalur-b revisi2 (terpasang hidup sisi server), kini
  meneruskan `Retry-After` ke loop utama. Satu proses satu
  rak; duplicate/stale selesai, conflict/401/403 berhenti
  total, antrean basi >15 menit dibuang, kunci idempotensi
  disimpan sebelum kirim pertama.
- `transport_https.py` — transport produksi yang sebelumnya
  belum ada: HTTPS saja, TLS ≥1.2 verifikasi sertifikat+host
  penuh, redirect tidak diikuti, timeout 15 detik, badan
  respons dibatasi, `Retry-After` diteruskan, galat TLS/
  jaringan = retry generik tanpa bocoran detail (JB-48).
- `snapshot_reader.py` — pembaca berkas snapshot EA: kontrak
  tulis atomik (.tmp lalu rename), allowlist ketat, desimal
  2 angka, currency apa adanya (USC), basi/masa-depan
  ditolak, snapshot sama tidak diantrekan ulang (state 0600,
  kunci idempotensi deterministik dari sidik isi), kesehatan
  EA tidak pernah lebih baik dari umur detak (JB-53).
- `ntp_client.py` — klien SNTP stdlib sebagai acuan jam tiap
  siklus produksi; validasi mode/stratum/originate; semua
  server gagal = tidak mengirim siklus itu (fail-closed).
  Pemeriksa silang, bukan pengganti sinkronisasi NTP OS.
- `credential_vault.py` — brankas kredensial per rak:
  Windows DPAPI terikat akun layanan, Linux Secret Service
  lewat `secret-tool` (rahasia via stdin). Platform/alat
  tidak ada = gagal tertutup, tanpa fallback teks polos/env.
- `main.py` — loop 60 detik/rak: NTP → snapshot → antre →
  flush; backoff eksponensial+jitter menghormati Retry-After;
  berhenti total keluar kode 2 agar terlihat manusia.
  Config JSON hanya bukan-rahasia; kunci config asing
  (termasuk kredensial) ditolak.
- `pasang.py` — alat pemilik: `--simpan-kredensial` (prompt
  tersembunyi, simpan ke brankas, verifikasi baca ulang tanpa
  menampilkan nilai) dan `--cek` (siap-jalan tanpa mengirim).
- `contoh-config-*.json`, `contoh-snapshot-dummy.json` —
  contoh; endpoint contoh wajib diganti pemilik, angka dummy.
  `snapshot_path` produksi wajib jalur absolut per terminal:
  `...\MetaQuotes\Terminal\<id-terminal>\MQL5\Files\snapshot-<rak>.json`
  (bukti demo pemilik 19 Des 2026: EA menulis ke
  `MQL5\Files` terminalnya, bukan Common Files). Placeholder
  ID terminal live dan uji_demo terpisah; Common Files tidak
  dipakai dan ditolak validasi config pada semua mode.
  Validasi produksi memastikan ekor jalur persis
  `Terminal\<id-terminal>\MQL5\Files\<berkas>.json`:
  segmen `.`/`..` dan subfolder sesudah `Files` ditolak
  (pengetatan catatan validasi Itaking 19 Des 2026).
- `../pasang/` — contoh unit systemd + daftar tugas Windows
  Task Scheduler per rak sebagai akun layanan.

Kontrak penulis snapshot (EA ringkasan baca-saja, di luar
paket ini): menulis berkas JSON allowlist secara atomik tiap
≤60 detik; `pl_today` = terealisasi hari Asia/Jakarta +
floating; tanpa nomor akun/posisi/nama EA; EA tidak memegang
kredensial sinkron, terminal kata sandi investor, tanpa
AutoTrading/jalur order.

## Isi layar (`layar/`)

- `syncSummary.ts` — baca view hidup `sync_summaries_current`
  (security_invoker; kolom persis migrasi jalur-b final),
  tanpa filter pemilik (RLS penegak), petakan ke
  `RackSummaryView` per rak: kosong berpanduan bukan 0, basi
  berlabel umur bukan 0, rak tidak pernah dijumlah, label
  P/L hari ini hanya bila `pl_date` = tanggal Asia/Jakarta
  saat tampil, kesehatan EA dinilai ulang dari detak, format
  desimal string tanpa float, currency apa adanya.
  Tampilan visual Bidara memakai `RackSummaryView` sebagai
  kontrak props; modul ini tidak menggambar UI.

## Uji luring (tanpa jaringan, tanpa kunci, angka dummy)

```
python3 tests/test_sender.py        # 11 uji inti antrean/HMAC
python3 tests/test_pengirim_vps.py  # 18 uji transport/NTP/
                                    # snapshot/brankas/siklus
node --experimental-strip-types tests/layar.test.mjs  # 8 uji layar
```

Yang BELUM terbukti dari berkas ini (jujur): DPAPI Windows dan
secret-tool di mesin pemilik, TLS ke endpoint hidup dari VPS,
SNTP keluar dari VPS, dan layar terjahit ke tampilan Bidara —
semuanya dibuktikan pada uji dummy pemilik
(`rencana-uji-dummy.md`), bukan diklaim dari paket ini.

## Urutan pasang pemilik (ringkas)

1. Salin paket ke VPS, buat akun layanan pengirim + ACL.
   Beri akun layanan akses baca (ACL read) ke folder
   `MQL5\Files` terminal rak yang bersangkutan saja.
2. Isi config per rak (endpoint proyek pemilik dan
   `snapshot_path` absolut ke `MQL5\Files` terminal rak itu;
   terminal/config live dan uji_demo terpisah, jangan
   menunjuk Common Files).
3. Terbitkan kredensial per rak lewat jalur aman yang sudah
   hidup; `pasang.py --simpan-kredensial` sebagai akun
   layanan; `pasang.py --cek` harus siap.
4. Jalankan uji dummy `rencana-uji-dummy.md` sampai residu
   nol; baru sesudah itu keputusan data asli Paint.
