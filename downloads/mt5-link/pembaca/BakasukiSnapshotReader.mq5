//+------------------------------------------------------------------+
//| BakasukiSnapshotReader.mq5                                       |
//| EA pembaca snapshot ringkasan MT5 per rak — BACA SAJA.           |
//|                                                                  |
//| Menulis satu berkas JSON allowlist per rak secara atomik         |
//| (.tmp lalu rename) untuk dibaca snapshot_reader.py pengirim VPS  |
//| yang sudah lulus uji dummy. Isi persis: total ekuitas, P/L hari  |
//| ini (Asia/Jakarta), kesehatan EA dari umur detak.                |
//|                                                                  |
//| Yang TIDAK ada di berkas ini, sengaja: jalur order/trade apa     |
//| pun, jaringan keluar, nomor akun, nama server,                   |
//| posisi rinci, saldo/margin, kredensial/kunci apa pun. EA ini     |
//| tidak butuh AutoTrading dan jalan di terminal kata sandi         |
//| investor. Satu instans = satu terminal = satu rak.               |
//+------------------------------------------------------------------+
#property copyright "Bakasuki"
#property version   "1.02"
#property description "Pembaca snapshot ringkasan per rak (baca saja): ekuitas, P/L hari ini, kesehatan EA."

enum ENUM_HEARTBEAT_MODE
  {
   HEARTBEAT_GLOBAL_VAR = 0, // detak EA strategi via GlobalVariable (bawaan, jujur)
   HEARTBEAT_SELF       = 1  // TERKUNCI: ditolak OnInit; hanya dibuka keputusan tercatat Paint + label berbeda
  };

input string              InpRack                       = "uji_demo"; // Rak: live | uji_demo
input int                 InpIntervalSeconds            = 60;         // Interval snapshot (detik, 15-600)
input ENUM_HEARTBEAT_MODE InpHeartbeatMode              = HEARTBEAT_GLOBAL_VAR; // Sumber detak kesehatan EA
input string              InpHeartbeatGlobalVar         = "";         // Nama GlobalVariable detak (kosong = BakasukiHeartbeat_<rak>)
input bool                InpUseCommonFiles             = false;      // Baku MQL5 Files per terminal; true ditolak OnInit
input string              InpSnapshotFileName           = "";         // Kosong saja = nama bawaan per rak; nama kustom ditolak OnInit
input bool                InpAllowAccountModeMismatch   = false;      // Izinkan rak tidak cocok mode akun (uji sadar saja)

string g_rack       = "";
string g_file       = "";
string g_tmp        = "";
string g_hb_name    = "";
int    g_common     = 0;

//+------------------------------------------------------------------+
//| Bantu format                                                     |
//+------------------------------------------------------------------+
string IsoUtc(const datetime t)
  {
   MqlDateTime dt;
   TimeToStruct(t, dt);
   return StringFormat("%04d-%02d-%02dT%02d:%02d:%02dZ",
                       dt.year, dt.mon, dt.day, dt.hour, dt.min, dt.sec);
  }

string JakartaDate(const datetime gmt_now)
  {
   MqlDateTime dt;
   TimeToStruct(gmt_now + 7 * 3600, dt); // Asia/Jakarta = UTC+7, tanpa DST
   return StringFormat("%04d-%02d-%02d", dt.year, dt.mon, dt.day);
  }

string Decimal2(const double v)
  {
   string s = StringFormat("%.2f", v);
   if(s == "-0.00")
      s = "0.00"; // nol negatif tidak pernah dikirim
   return s;
  }

bool NamaBerkasAman(const string nama)
  {
   if(StringLen(nama) == 0 || StringLen(nama) > 64)
      return false;
   // Tanpa pemisah jalur: berkas selalu di folder Files/Common sandbox MT5.
   if(StringFind(nama, "/") >= 0 || StringFind(nama, "\\") >= 0 ||
      StringFind(nama, ":") >= 0 || StringFind(nama, "..") >= 0)
      return false;
   return true;
  }

bool MataUangAman(const string currency)
  {
   // Persis [A-Z]{3} sesudah huruf besar: tidak ada karakter lain
   // yang bisa menyusup mentah ke JSON (pengetatan Netsu).
   if(StringLen(currency) != 3)
      return false;
   for(int i = 0; i < 3; i++)
     {
      ushort c = StringGetCharacter(currency, i);
      if(c < 'A' || c > 'Z')
         return false;
     }
   return true;
  }

//+------------------------------------------------------------------+
//| Rak harus cocok mode akun, kecuali pemilik sadar mengizinkan.    |
//| live di akun demo / uji_demo di akun asli = salah label rak,     |
//| snapshot tidak ditulis (fail-closed).                            |
//+------------------------------------------------------------------+
bool ModeAkunCocok()
  {
   long mode = AccountInfoInteger(ACCOUNT_TRADE_MODE);
   if(g_rack == "live")
      return mode == ACCOUNT_TRADE_MODE_REAL;
   return mode == ACCOUNT_TRADE_MODE_DEMO || mode == ACCOUNT_TRADE_MODE_CONTEST;
  }

//+------------------------------------------------------------------+
//| P/L terealisasi hari Asia/Jakarta.                               |
//| Jumlah profit+swap+komisi+fee semua deal beli/jual yang cap      |
//| waktunya jatuh pada tanggal Jakarta berjalan. Deal saldo         |
//| (deposit/withdraw), kredit, bonus, charge, koreksi TIDAK         |
//| dihitung: bukan P/L trading. Komisi deal pembuka hari ini ikut   |
//| terhitung hari ini (pandangan arus kas hari berjalan).           |
//|                                                                  |
//| Cap waktu deal adalah waktu server; offset server terhadap GMT   |
//| dihitung saat snapshot diambil. Pada hari transisi DST server,   |
//| deal dekat tengah malam Jakarta bisa bergeser <=1 jam dari       |
//| batas hari — dicatat sebagai batasan di kontrak, bukan           |
//| disembunyikan.                                                   |
//+------------------------------------------------------------------+
double PlTerealisasiHariJakarta(const datetime gmt_now, bool &ok)
  {
   ok = false;
   MqlDateTime dt;
   TimeToStruct(gmt_now + 7 * 3600, dt);
   dt.hour = 0;
   dt.min  = 0;
   dt.sec  = 0;
   datetime tengah_malam_jakarta_gmt = StructToTime(dt) - 7 * 3600;

   datetime server_now   = TimeTradeServer();
   long     offset_server = (long)server_now - (long)gmt_now;
   datetime dari_server  = tengah_malam_jakarta_gmt + (datetime)offset_server;

   if(!HistorySelect(dari_server, server_now))
      return 0.0;

   double total = 0.0;
   int n = HistoryDealsTotal();
   for(int i = 0; i < n; i++)
     {
      ulong ticket = HistoryDealGetTicket(i);
      if(ticket == 0)
         continue;
      ENUM_DEAL_TYPE type = (ENUM_DEAL_TYPE)HistoryDealGetInteger(ticket, DEAL_TYPE);
      if(type != DEAL_TYPE_BUY && type != DEAL_TYPE_SELL)
         continue; // saldo/kredit/bonus/charge/koreksi bukan P/L
      datetime deal_gmt = (datetime)HistoryDealGetInteger(ticket, DEAL_TIME)
                          - (datetime)offset_server;
      if(deal_gmt < tengah_malam_jakarta_gmt ||
         deal_gmt >= tengah_malam_jakarta_gmt + 86400)
         continue;
      total += HistoryDealGetDouble(ticket, DEAL_PROFIT)
             + HistoryDealGetDouble(ticket, DEAL_SWAP)
             + HistoryDealGetDouble(ticket, DEAL_COMMISSION)
             + HistoryDealGetDouble(ticket, DEAL_FEE);
     }
   ok = true;
   return total;
  }

//+------------------------------------------------------------------+
//| P/L melayang posisi terbuka: profit + swap per posisi.          |
//| Komisi posisi terbuka sudah tercatat sebagai deal pembuka,       |
//| jadi tidak dihitung dobel di sini.                               |
//+------------------------------------------------------------------+
double PlMelayang()
  {
   double total = 0.0;
   int n = PositionsTotal();
   for(int i = 0; i < n; i++)
     {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0)
         continue;
      total += PositionGetDouble(POSITION_PROFIT)
             + PositionGetDouble(POSITION_SWAP);
     }
   return total;
  }

//+------------------------------------------------------------------+
//| Kesehatan EA dari umur detak, ambang putusan Paint:              |
//| <=2 menit healthy, >2-10 degraded, >10 offline,                 |
//| tanpa detak unknown (detak null).                                |
//| Mode GLOBAL_VAR: EA strategi menulis GlobalVariable              |
//| "BakasukiHeartbeat_<rak>" = TimeGMT() berkala (lihat             |
//| potongan-detak-ea-strategi.mqh). Belum ada yang menulis =        |
//| unknown, tidak pernah diklaim sehat. Detak dari masa depan       |
//| (salah jam/salah sumber) juga unknown agar bug terlihat.         |
//+------------------------------------------------------------------+
bool BacaDetak(const datetime gmt_now, datetime &detak, string &status)
  {
   detak  = 0;
   status = "unknown";
   // HEARTBEAT_SELF terkunci di OnInit: kesehatan tidak pernah
   // diklaim dari EA pembaca yang hidup.
   if(!GlobalVariableCheck(g_hb_name))
      return false;
   double v = GlobalVariableGet(g_hb_name);
   if(!MathIsValidNumber(v) || v <= 0.0 || v > (double)gmt_now)
      return false;
   detak = (datetime)v;
   long umur = (long)gmt_now - (long)detak;
   if(umur <= 2 * 60)
      status = "healthy";
   else if(umur <= 10 * 60)
      status = "degraded";
   else
      status = "offline";
   return true;
  }

//+------------------------------------------------------------------+
//| Ambil snapshot dan tulis atomik. Gagal apa pun = tidak menulis   |
//| berkas baru siklus ini; snapshot lama menua dan berlabel basi    |
//| di layar, tidak pernah diganti angka karangan/nol.               |
//+------------------------------------------------------------------+
void TulisSnapshot()
  {
   if(!TerminalInfoInteger(TERMINAL_CONNECTED))
     {
      Print("Bakasuki snapshot ", g_rack,
            ": terminal tidak terhubung, snapshot tidak ditulis.");
      return;
     }
   if(!InpAllowAccountModeMismatch && !ModeAkunCocok())
     {
      Print("Bakasuki snapshot ", g_rack,
            ": mode akun tidak cocok rak, snapshot tidak ditulis.");
      return;
     }

   string currency = AccountInfoString(ACCOUNT_CURRENCY);
   StringToUpper(currency); // mis. USc -> USC, apa adanya selain huruf besar
   if(!MataUangAman(currency))
     {
      Print("Bakasuki snapshot ", g_rack,
            ": mata uang akun bukan persis [A-Z]{3}, snapshot tidak ditulis.");
      return;
     }

   datetime gmt_now = TimeGMT();
   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   bool ok_histori = false;
   double pl_today = PlTerealisasiHariJakarta(gmt_now, ok_histori) + PlMelayang();
   if(!ok_histori || !MathIsValidNumber(equity) || !MathIsValidNumber(pl_today))
     {
      Print("Bakasuki snapshot ", g_rack,
            ": histori/angka tidak terbaca, snapshot tidak ditulis.");
      return;
     }

   datetime detak;
   string status;
   bool ada_detak = BacaDetak(gmt_now, detak, status);
   string detak_json = ada_detak ? "\"" + IsoUtc(detak) + "\"" : "null";

   // Allowlist persis kontrak snapshot_reader.py. idempotency_key
   // sengaja tidak ditulis EA: pengirim membuatnya deterministik
   // dari sidik isi, jadi EA tidak memegang penanda apa pun.
   string json = StringFormat(
      "{\n"
      "  \"schema_version\": 1,\n"
      "  \"rack\": \"%s\",\n"
      "  \"currency\": \"%s\",\n"
      "  \"total_equity\": \"%s\",\n"
      "  \"pl_today\": \"%s\",\n"
      "  \"pl_date\": \"%s\",\n"
      "  \"ea_health_status\": \"%s\",\n"
      "  \"ea_last_heartbeat_at\": %s,\n"
      "  \"source_ts\": \"%s\"\n"
      "}\n",
      g_rack, currency, Decimal2(equity), Decimal2(pl_today),
      JakartaDate(gmt_now), status, detak_json, IsoUtc(gmt_now));

   // Baku tertulis: MQL5 Files per terminal, bukan Common Files.
   int flags = FILE_WRITE | FILE_BIN | FILE_ANSI;
   int h = FileOpen(g_tmp, flags);
   if(h == INVALID_HANDLE)
     {
      Print("Bakasuki snapshot ", g_rack, ": gagal membuka .tmp, galat ",
            GetLastError(), ".");
      return;
     }
   uint tertulis = FileWriteString(h, json);
   FileClose(h);
   if(tertulis != (uint)StringLen(json))
     {
      // Tulis tidak utuh: jangan rename; snapshot lama menua
      // berlabel basi, tidak diganti berkas separuh.
      Print("Bakasuki snapshot ", g_rack,
            ": tulis .tmp tidak utuh, snapshot tidak di-rename.");
      FileDelete(g_tmp, g_common);
      return;
     }

   // Rename menimpa tujuan: pembaca hanya pernah melihat berkas utuh.
   if(!FileMove(g_tmp, g_common, g_file, FILE_REWRITE))
     {
      Print("Bakasuki snapshot ", g_rack, ": gagal rename snapshot, galat ",
            GetLastError(), ".");
      FileDelete(g_tmp, g_common);
      return;
     }
   // Log lokal tanpa angka keuangan.
   Print("Bakasuki snapshot ", g_rack, " tertulis ", IsoUtc(gmt_now),
         " status EA ", status, ".");
  }

//+------------------------------------------------------------------+
int OnInit()
  {
   g_rack = InpRack;
   if(g_rack != "live" && g_rack != "uji_demo")
     {
      Print("Bakasuki: InpRack harus live atau uji_demo.");
      return INIT_PARAMETERS_INCORRECT;
     }
   if(InpIntervalSeconds < 15 || InpIntervalSeconds > 600)
     {
      Print("Bakasuki: InpIntervalSeconds harus 15-600.");
      return INIT_PARAMETERS_INCORRECT;
     }
   if(InpHeartbeatMode != HEARTBEAT_GLOBAL_VAR)
     {
      Print("Bakasuki: HEARTBEAT_SELF terkunci; hanya dibuka ",
            "keputusan tercatat Paint + label berbeda.");
      return INIT_PARAMETERS_INCORRECT;
     }
   if(InpUseCommonFiles)
     {
      Print("Bakasuki: Common Files tidak dipakai; baku MQL5 Files ",
            "per terminal.");
      return INIT_PARAMETERS_INCORRECT;
     }
   if(InpSnapshotFileName != "")
     {
      Print("Bakasuki: nama berkas kustom tidak dipakai; baku nama ",
            "bawaan per rak.");
      return INIT_PARAMETERS_INCORRECT;
     }
   g_file = (g_rack == "live") ? "snapshot-live.json"
                               : "snapshot-uji-demo.json";
   if(!NamaBerkasAman(g_file))
     {
      Print("Bakasuki: nama berkas snapshot tidak aman.");
      return INIT_PARAMETERS_INCORRECT;
     }
   g_tmp     = g_file + ".tmp";
   g_common  = 0; // selalu MQL5 Files per terminal
   g_hb_name = InpHeartbeatGlobalVar;
   if(g_hb_name == "")
      g_hb_name = "BakasukiHeartbeat_" + g_rack;

   if(!EventSetTimer(InpIntervalSeconds))
     {
      Print("Bakasuki: gagal memasang timer, galat ", GetLastError(), ".");
      return INIT_FAILED;
     }
   TulisSnapshot(); // percobaan pertama; gagal sambung dicoba lagi timer
   return INIT_SUCCEEDED;
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
  }

void OnTimer()
  {
   // Timer, bukan tick: snapshot tetap berjalan saat pasar tutup
   // dan tidak ada tick masuk.
   TulisSnapshot();
  }

void OnTick()
  {
   // Sengaja kosong. EA ini tidak bereaksi ke tick dan tidak
   // punya jalur order.
  }
//+------------------------------------------------------------------+
