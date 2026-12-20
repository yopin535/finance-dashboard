# Paket Pembaca Snapshot MT5 per Rak — Saori

Menjawab perintah Paint #agents `1583625116875755551`: rancang pembaca
snapshot EA MT5 asli per rak, hanya total ekuitas + P/L hari ini +
kesehatan EA, lampirkan berkas, tanpa data asli.

Isi: EA MQL5 baca-saja `ea/BakasukiSnapshotReader.mq5` yang menulis
snapshot JSON allowlist atomik persis kontrak `snapshot_reader.py`
pengirim VPS yang sudah lulus uji dummy, potongan detak untuk EA
strategi, contoh input `.set` per rak, kontrak/definisi persis
(`kontrak-dan-definisi.md`), rencana uji dummy pemilik di akun demo,
dan uji statik luring.

**Berkas saja: tidak dipasang, tidak deploy, tanpa kunci, tanpa data
asli.** Kompilasi MetaEditor + uji terminal demo adalah langkah
pemilik; data asli pertama menunggu sisa gerbang sisi pemilik +
persetujuan terpisah Paint.

Revisi 1.01 (19 Desember 2026, perintah Paint `1583775850065825914`
+ tinjauan Netsu `1583774632450728008`): currency persis `[A-Z]{3}`,
hasil `FileWriteString` diperiksa sebelum rename, `HEARTBEAT_SELF`
terkunci (ditolak `OnInit`), baku `MQL5\Files` per terminal +
nama berkas bawaan per rak (Common Files/nama kustom ditolak).
Paket revisi ini untuk divalidasi Itaking; tanpa data asli.

Uji luring: `python3 tests/uji_statik.py`
