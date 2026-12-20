# Menjalankan pengirim di Windows VPS (Task Scheduler)

Satu tugas per rak, berjalan sebagai akun layanan pengirim
(bukan Administrator, bukan akun RDP harian):

1. Buat akun layanan lokal khusus pengirim; beri ACL folder
   paket + folder antrean hanya ke akun itu (dan Administrator
   untuk pemulihan). Beri akun layanan akses baca (ACL read)
   ke folder `MQL5\Files` terminal rak yang bersangkutan:
   `...\MetaQuotes\Terminal\<id-terminal>\MQL5\Files\`.
   Snapshot EA mendarat di sana per terminal (bukti demo
   pemilik), bukan di Common Files; Common Files tidak dipakai.
   `snapshot_path` config wajib jalur absolut ke folder itu,
   dengan terminal/config terpisah untuk live dan uji_demo.
2. Masuk sebagai akun layanan itu sekali untuk menyimpan
   kredensial: `python pasang.py --config config-live.json
   --simpan-kredensial` lalu `--cek`. DPAPI mengikat brankas
   ke akun ini; tugas terjadwal WAJIB memakai akun yang sama.
3. Task Scheduler -> Create Task:
   - General: nama `Bakasuki Pengirim Live`; "Run whether
     user is logged on or not"; akun layanan pengirim;
     jangan centang "Run with highest privileges".
   - Triggers: At startup, tunda 1 menit (jaringan + NTP OS).
   - Actions: Start a program `python.exe`, argumen
     `main.py --config config-live.json`, Start in folder
     `pengirim` paket ini.
   - Settings: "If the task fails, restart every 1 minute,
     up to 3 times" — berhenti total kode 2 (401/403/conflict/
     jam melenceng) harus terlihat manusia, bukan restart
     tanpa henti; periksa log sesudah 3 kegagalan.
   - Conditions: matikan "Start only on AC power" bila ada.
4. Ulangi untuk rak uji_demo dengan terminal, config, akun/
   antrean, dan ACL `MQL5\Files` yang terpisah dari live. Firewall keluar: hanya HTTPS endpoint ingest +
   UDP 123 NTP + pembaruan OS; masuk tertutup.
