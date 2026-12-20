#!/usr/bin/env python3
"""Pengirim ringkasan MT5/VPS — inti antrean/HMAC jalur (b) Saori,
mengikuti
keputusan Paint 1583288299349614633 (kredensial per rak + HMAC,
bearer ditolak), migrasi kukiza revisi1, dan syarat Netsu.

Paket siap pasang atas perintah Paint 1583595414886551632:
transport HTTPS (transport_https.py), pembaca snapshot
(snapshot_reader.py), NTP (ntp_client.py), brankas kredensial
(credential_vault.py), dan loop utama (main.py) ada di modul
terpisah dalam paket yang sama. Berkas ini sendiri tetap tanpa
jaringan dan bisa diuji luring. Belum dipasang ke VPS/MT5 mana
pun oleh Saori, tanpa kunci asli, tanpa data asli; pemasangan
dan penerbitan kredensial dilakukan pemilik.

Batas yang ditegakkan kode ini:
- Satu proses = satu rak = satu kredensial rak itu.
- Payload persis allowlist Netsu; tidak ada nomor akun, posisi
  detail, nama EA/server broker, atau identitas pemilik.
- idempotency_key dibuat sekali per snapshot dan DISIMPAN di antrean
  SQLite sebelum kirim pertama; retry memakai kunci yang sama persis.
- Antrean basi >15 menit dibuang, diganti snapshot segar; tidak
  membanjiri server sesudah VPS lama mati.
- duplicate/stale = selesai, buang dari antrean. conflict = berhenti
  dan tandai (bug), jangan buat kunci baru untuk isi sama.
  401/403 = berhenti total sampai manusia memeriksa.
- Jam melenceng >5 menit dari acuan = berhenti mengirim, tandai
  lokal (bukan mengirim cap waktu salah). Mode produksi
  (production=True) WAJIB acuan jam tepercaya (reference_unix dari
  NTP) pada setiap flush; tanpa acuan pengirim menolak jalan.
- Berkas antrean SQLite berisi ringkasan keuangan: dibuat/dikunci
  izin 0600 (termasuk -wal/-shm bila ada). Di Windows os.chmod
  terbatas — pasang ACL hanya akun layanan pengirim pada folder
  antrean + berkas snapshot EA->pengirim (lihat README paket).
- Snapshot baru dengan idempotency_key sama tapi isi beda tidak
  dibuang diam-diam: dicatat di log lokal, isi pertama dipertahankan.
- Log hanya waktu/rak/hasil/idempotency_key; tanpa kredensial,
  tanpa header autentikasi, tanpa isi keuangan.
- Tidak ada jalur order sama sekali di berkas ini: tidak ada
  panggilan trade/order, tidak butuh AutoTrading. Terminal MT5
  cukup kata sandi investor (baca-saja); EA ringkasan hanya menulis
  berkas snapshot ringkasan yang dibaca pengirim ini.

Kredensial dibaca dari brankas OS oleh pemanggil dan diserahkan ke
SenderConfig di memori; berkas ini tidak membaca/menulis kredensial
ke disk, .set, atau variabel lingkungan.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import sqlite3
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Optional

ALLOWED_FIELDS = {
    "schema_version",
    "rack",
    "currency",
    "total_equity",
    "pl_today",
    "pl_date",
    "ea_health_status",
    "ea_last_heartbeat_at",
    "source_ts",
    "idempotency_key",
}
STALE_QUEUE_SECONDS = 15 * 60
MAX_CLOCK_SKEW_SECONDS = 5 * 60


@dataclass
class SenderConfig:
    rack: str  # 'live' | 'uji_demo', satu proses satu rak
    endpoint: str  # https saja; diverifikasi pemanggil + transport
    credential_id: str
    signing_key: bytes  # WAJIB 32 byte mentah; mode bearer dihapus
    queue_path: Path = Path("antrean-pengirim.sqlite3")
    production: bool = False  # True = acuan jam NTP wajib tiap flush

    def __post_init__(self) -> None:
        if self.rack not in ("live", "uji_demo"):
            raise ValueError("rack harus live atau uji_demo")
        if not self.endpoint.startswith("https://"):
            raise ValueError("endpoint wajib https, tanpa fallback http")
        if not isinstance(self.signing_key, (bytes, bytearray)) or len(self.signing_key) != 32:
            raise ValueError(
                "signing_key wajib 32 byte mentah (dekode base64url "
                "tampil-sekali dari issue-sync-credential); "
                "mode bearer sudah dihapus"
            )
        self.signing_key = bytes(self.signing_key)


@dataclass
class SendResult:
    status: int  # kode HTTP; 0 = gagal jaringan/timeout
    body: dict = field(default_factory=dict)
    retry_after_seconds: Optional[float] = None  # dari Retry-After


# Transport disuntik supaya uji luring tanpa jaringan. Transport
# produksi: HTTPS TLS>=1.2 verifikasi sertifikat penuh, tanpa opsi
# abaikan galat sertifikat; di MT5 daftar WebRequest hanya endpoint.
Transport = Callable[[str, dict, bytes], SendResult]


def validate_snapshot(snapshot: dict, rack: str) -> dict:
    """Allowlist ketat sisi pengirim (server tetap menolak ulang)."""
    unknown = set(snapshot) - ALLOWED_FIELDS
    if unknown:
        raise ValueError(f"field di luar allowlist: {sorted(unknown)}")
    missing = ALLOWED_FIELDS - set(snapshot) - {"ea_last_heartbeat_at"}
    if missing:
        raise ValueError(f"field wajib hilang: {sorted(missing)}")
    if snapshot["rack"] != rack:
        raise ValueError("snapshot rak lain di proses rak ini")
    if snapshot["schema_version"] != 1:
        raise ValueError("schema_version harus 1")
    return snapshot


def auth_headers(config: SenderConfig, raw_body: bytes, now_unix: int) -> dict:
    """Header HMAC saja; tidak ada header bearer x-sync-credential."""
    message = f"{now_unix}.".encode() + raw_body
    signature = hmac.new(
        config.signing_key, message, hashlib.sha256
    ).hexdigest()
    return {
        "content-type": "application/json",
        "x-sync-credential-id": config.credential_id,
        "x-sync-timestamp": str(now_unix),
        "x-sync-signature": signature,
    }


class Sender:
    """Antrean lokal + perilaku kirim/retry per kontrak kukiza/Netsu."""

    def __init__(
        self,
        config: SenderConfig,
        transport: Transport,
        clock: Callable[[], float] = time.time,
        log: Callable[[str], None] = lambda line: None,
    ) -> None:
        self.config = config
        self.transport = transport
        self.clock = clock
        self.log = log
        self.halted: Optional[str] = None  # alasan berhenti total
        self.last_retry_after_seconds: Optional[float] = None
        self._lock_queue_files(create=True)
        self._db = sqlite3.connect(config.queue_path)
        self._db.execute("PRAGMA journal_mode=WAL")
        self._lock_queue_files()
        self._db.execute(
            "CREATE TABLE IF NOT EXISTS antrean ("
            " idempotency_key TEXT PRIMARY KEY,"
            " source_ts TEXT NOT NULL,"
            " body TEXT NOT NULL,"
            " attempts INTEGER NOT NULL DEFAULT 0)"
        )
        self._db.commit()
        self._lock_queue_files()

    def _lock_queue_files(self, create: bool = False) -> None:
        """Izin 0600 berkas antrean + -wal/-shm/-journal bila ada.

        Berkas dibuat dengan mode 0600 sejak awal (bukan dibuat
        longgar lalu dikencangkan). Di Windows os.chmod hanya
        mengatur bit baca-saja; perlindungan nyata di sana ACL
        folder/akun layanan (README paket), bukan fungsi ini."""
        path = Path(self.config.queue_path)
        if str(path) == ":memory:":
            return
        if create and not path.exists():
            fd = os.open(path, os.O_CREAT | os.O_WRONLY, 0o600)
            os.close(fd)
        for candidate in (
            path,
            Path(str(path) + "-wal"),
            Path(str(path) + "-shm"),
            Path(str(path) + "-journal"),
        ):
            if candidate.exists():
                try:
                    os.chmod(candidate, 0o600)
                except OSError:
                    pass  # Windows/FS asing: ACL yang berlaku

    def _log(self, result: str, key: str) -> None:
        stamp = datetime.fromtimestamp(self.clock(), timezone.utc).isoformat()
        self.log(f"{stamp} rack={self.config.rack} hasil={result} kunci={key}")

    def enqueue(self, snapshot: dict) -> str:
        """Simpan snapshot + kuncinya SEBELUM kirim pertama.

        Kunci dibuat di sini bila EA belum membuatnya, lalu tidak
        pernah berubah untuk snapshot ini (restart aman)."""
        snapshot = dict(snapshot)
        snapshot.setdefault("idempotency_key", str(uuid.uuid4()))
        validate_snapshot(snapshot, self.config.rack)
        body = json.dumps(snapshot, separators=(",", ":"), sort_keys=True)
        existing = self._db.execute(
            "SELECT body FROM antrean WHERE idempotency_key = ?",
            (snapshot["idempotency_key"],),
        ).fetchone()
        if existing is not None:
            if existing[0] != body:
                # Kunci sama isi beda: JANGAN diam-diam dibuang dan
                # jangan timpa isi pertama (idempotensi). Catat log
                # lokal (kunci saja, tanpa isi keuangan) — ini bug
                # EA/pengirim yang harus diperiksa manusia.
                self._log("konflik_kunci_antrean_isi_beda", snapshot["idempotency_key"])
            return snapshot["idempotency_key"]
        self._db.execute(
            "INSERT INTO antrean (idempotency_key, source_ts, body)"
            " VALUES (?, ?, ?)",
            (snapshot["idempotency_key"], snapshot["source_ts"], body),
        )
        self._db.commit()
        self._lock_queue_files()
        return snapshot["idempotency_key"]

    def _purge_stale(self, now_unix: float) -> None:
        rows = self._db.execute(
            "SELECT idempotency_key, source_ts FROM antrean"
        ).fetchall()
        for key, source_ts in rows:
            age = now_unix - datetime.fromisoformat(
                source_ts.replace("Z", "+00:00")
            ).timestamp()
            if age > STALE_QUEUE_SECONDS:
                self._db.execute(
                    "DELETE FROM antrean WHERE idempotency_key = ?", (key,)
                )
                self._log("antrean_basi_dibuang", key)
        self._db.commit()

    def flush(self, reference_unix: Optional[float] = None) -> str:
        """Kirim antrean tertua dulu, satu per satu.

        reference_unix = acuan jam tepercaya (NTP). Mode produksi
        wajib menyuplainya: tanpa acuan, cek jam melenceng tidak
        pernah jalan, jadi pengirim menolak mengirim. Selisih
        >5 menit dari acuan = berhenti, jangan kirim cap waktu
        salah. Mode uji (production=False) boleh tanpa acuan."""
        if self.halted:
            return "berhenti"
        if self.config.production and reference_unix is None:
            self.halted = "acuan_jam_wajib"
            self._log("berhenti_tanpa_acuan_jam_produksi", "-")
            return "berhenti"
        now = self.clock()
        if reference_unix is not None and abs(now - reference_unix) > MAX_CLOCK_SKEW_SECONDS:
            self.halted = "jam_melenceng"
            self._log("berhenti_jam_melenceng", "-")
            return "berhenti"
        self._purge_stale(now)
        rows = self._db.execute(
            "SELECT idempotency_key, body, attempts FROM antrean"
            " ORDER BY source_ts ASC"
        ).fetchall()
        for key, body, attempts in rows:
            raw = body.encode()
            headers = auth_headers(self.config, raw, int(self.clock()))
            result = self.transport(self.config.endpoint, headers, raw)
            if result.status in (200, 201):
                # created/updated/duplicate/stale: semua selesai.
                outcome = (
                    "duplicate"
                    if result.body.get("duplicate")
                    else "stale"
                    if result.body.get("stale")
                    else "tersimpan"
                )
                self._db.execute(
                    "DELETE FROM antrean WHERE idempotency_key = ?", (key,)
                )
                self._db.commit()
                self._log(outcome, key)
            elif result.status == 409:
                # Konflik kunci: bug pengirim. Berhenti, tandai,
                # jangan buat kunci baru untuk isi yang sama.
                self.halted = "conflict"
                self._log("berhenti_conflict", key)
                return "berhenti"
            elif result.status in (401, 403):
                # Kredensial mati/dicabut/rak salah: berhenti total
                # sampai manusia memeriksa, jangan hantam server.
                self.halted = f"http_{result.status}"
                self._log(f"berhenti_http_{result.status}", key)
                return "berhenti"
            else:
                # Jaringan/5xx/429: simpan di antrean, kunci sama
                # pada retry; pemanggil menjadwalkan backoff
                # eksponensial + jitter dan menghormati Retry-After.
                self._db.execute(
                    "UPDATE antrean SET attempts = attempts + 1"
                    " WHERE idempotency_key = ?",
                    (key,),
                )
                self._db.commit()
                self.last_retry_after_seconds = result.retry_after_seconds
                self._log(f"retry_http_{result.status}", key)
                return "retry"

        self.last_retry_after_seconds = None
        return "selesai"

    def pending(self) -> int:
        return self._db.execute("SELECT COUNT(*) FROM antrean").fetchone()[0]
