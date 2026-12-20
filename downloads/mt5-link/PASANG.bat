@echo off
setlocal
cd /d %~dp0pengirim
echo === Pasang Pengirim Ringkasan MT5 ===
set /p RAK=Rak? ketik live atau uji lalu Enter:
if /i "%RAK%"=="uji" (set CFG=config-uji-demo.json& set CONTOH=contoh-config-uji-demo.json) else (set CFG=config-live.json& set CONTOH=contoh-config-live.json)
if not exist %CFG% copy %CONTOH% %CFG% >nul
echo.
echo Config %CFG% akan dibuka di Notepad.
echo Periksa snapshot_path: harus menunjuk snapshot-*.json di MQL5\Files terminalmu.
echo Simpan lalu tutup Notepad untuk lanjut.
notepad %CFG%
echo.
echo Sekarang tempel ID kredensial + kunci dari dashboard (langkah 1).
python pasang.py --config %CFG% --simpan-kredensial
echo.
echo Cek pemasangan:
python pasang.py --config %CFG% --cek
echo.
echo Kalau cek lulus, jadwalkan pengiriman tiap 60 detik:
echo   schtasks /create /tn "FinanceSender-%RAK%" /sc minute /mo 1 /tr "python \"%CD%\main.py\" --config \"%CD%\%CFG%\""
echo Jalankan perintah di atas sekali di Command Prompt, lalu lihat dashboard:
echo status rak harus Segar dalam +-1 menit.
pause
