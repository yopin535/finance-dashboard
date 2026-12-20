#!/usr/bin/env python3
"""Pembaca berkas snapshot EA -> pengirim.

Kontrak berkas (penulisnya EA ringkasan baca-saja di terminal):
- Satu berkas JSON per rak, ditulis atomik: tulis ke
  `<nama>.tmp` lalu rename menimpa berkas tujuan. Pembaca
  tidak pernah membaca .tmp.
- Isi persis allowlist payload (schema_version, rack,
  currency, total_equity, pl_today, pl_date, ea_health_status,
  ea_last_heartbeat_at, source_ts; idempotency_key boleh ada
  atau tidak). Field lain = ditolak, bukan diabaikan.
- total_equity/pl_today string desimal 2 angka di belakang
  koma; currency 3 huruf besar (USC apa adanya); pl_date
  tanggal Asia/Jakarta; source_ts UTC ISO 8601.
- EA tidak memegang kredensial sinkron dan tidak bicara
  jaringan; pengirim tidak bicara ke MT5.

Perilaku pembaca:
- Berkas hilang/rusak/setengah tertulis -> tidak ada snapshot
  siklus ini (alasan tercatat), siklus berikutnya mencoba
  lagi; tidak mengarang nilai.
- Snapshot sama persis (sidik isi sama) tidak diantrekan
  ulang tiap menit: keadaan terakhir disimpan di berkas
  state izin 0600. Kunci idempotensi yang hilang dibuat
  deterministik dari sidik isi (uuid5), jadi restart pun
  kunci snapshot yang sama tidak berubah.
- Snapshot basi >15 menit atau source_ts >5 menit di masa
  depan ditolak di sini (antrean sender juga membuang basi).
- Kesehatan EA tidak pernah lebih baik dari umur detak
  (JB-53): <=2 menit healthy, >2-10 degraded, >10 offline,
  tanpa detak unknown. Status EA yang lebih buruk dari
  turunan detak dipertahankan apa adanya.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from sender import validate_snapshot

MAX_SNAPSHOT_BYTES = 64 * 1024
STALE_SECONDS = 15 * 60
FUTURE_SECONDS = 5 * 60
_DECIMAL = re.compile(r"^-?\d+\.\d{2}$")
_CURRENCY = re.compile(r"^[A-Z]{3}$")
_HEALTH_ORDER = {"healthy": 0, "degraded": 1, "offline": 2, "unknown": 3}
_UUID_NS = uuid.UUID("6ba7b810-9dad-11d1-80b4-00c04fd430c8")


@dataclass
class ReadResult:
    snapshot: Optional[dict]
    reason: str  # ok | hilang | rusak | duplikat | basi | masa_depan | ditolak


def _parse_ts(value) -> datetime:
    if not isinstance(value, str):
        raise ValueError("cap waktu bukan teks")
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def derive_health(reported: str, heartbeat_at, now: datetime) -> str:
    if heartbeat_at is None:
        return "unknown"
    age = (now - _parse_ts(heartbeat_at)).total_seconds()
    if age <= 2 * 60:
        derived = "healthy"
    elif age <= 10 * 60:
        derived = "degraded"
    else:
        derived = "offline"
    if reported not in _HEALTH_ORDER:
        raise ValueError("ea_health_status tidak dikenal")
    if reported == "unknown":
        return derived if derived != "healthy" else "unknown"
    # Yang lebih buruk menang: status tidak boleh lebih baik
    # dari turunan umur detak, dan laporan buruk EA tidak
    # diperbaiki diam-diam oleh detak segar.
    return reported if _HEALTH_ORDER[reported] >= _HEALTH_ORDER[derived] else derived


def fingerprint(snapshot: dict) -> str:
    isi = {k: v for k, v in snapshot.items() if k != "idempotency_key"}
    canonical = json.dumps(isi, separators=(",", ":"), sort_keys=True)
    return hashlib.sha256(canonical.encode()).hexdigest()


class SnapshotReader:
    def __init__(self, snapshot_path: Path, rack: str,
                 state_path: Path) -> None:
        self.snapshot_path = Path(snapshot_path)
        self.rack = rack
        self.state_path = Path(state_path)

    def _last_fingerprint(self) -> Optional[str]:
        try:
            data = json.loads(self.state_path.read_text())
            return data.get("fingerprint")
        except Exception:
            return None

    def mark_enqueued(self, snapshot: dict) -> None:
        """Catat sidik sesudah snapshot masuk antrean sender.

        Urutan aman: antrean dulu, state kemudian. Crash di
        antaranya hanya membuat snapshot yang sama diantrekan
        ulang dengan kunci+isi sama persis (didedupe sender
        dan server), tidak pernah kunci baru untuk isi sama.
        """
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = Path(str(self.state_path) + ".tmp")
        fd = os.open(tmp, os.O_CREAT | os.O_WRONLY | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as fh:
            json.dump({"fingerprint": fingerprint(snapshot)}, fh)
        os.replace(tmp, self.state_path)
        try:
            os.chmod(self.state_path, 0o600)
        except OSError:
            pass  # Windows: ACL folder yang berlaku

    def read(self, now: Optional[datetime] = None) -> ReadResult:
        now = now or datetime.now(timezone.utc)
        try:
            raw = self.snapshot_path.read_bytes()
        except FileNotFoundError:
            return ReadResult(None, "hilang")
        except OSError:
            return ReadResult(None, "rusak")
        if len(raw) > MAX_SNAPSHOT_BYTES:
            return ReadResult(None, "ditolak")
        try:
            snapshot = json.loads(raw.decode("utf-8"))
            if not isinstance(snapshot, dict):
                raise ValueError("snapshot bukan objek")
            # idempotency_key boleh tidak ada di berkas EA; kunci
            # deterministik dipasang di bawah sesudah validasi.
            validate_snapshot(
                {**snapshot, "idempotency_key":
                 snapshot.get("idempotency_key") or "pending"},
                self.rack)
            if not _DECIMAL.match(str(snapshot["total_equity"])):
                raise ValueError("total_equity bukan desimal 2 angka")
            if not _DECIMAL.match(str(snapshot["pl_today"])):
                raise ValueError("pl_today bukan desimal 2 angka")
            if not _CURRENCY.match(str(snapshot["currency"])):
                raise ValueError("currency bukan 3 huruf besar")
            datetime.strptime(str(snapshot["pl_date"]), "%Y-%m-%d")
            source_ts = _parse_ts(snapshot["source_ts"])
            heartbeat = snapshot.get("ea_last_heartbeat_at")
            if heartbeat is not None:
                _parse_ts(heartbeat)
            snapshot = dict(snapshot)
            snapshot["ea_health_status"] = derive_health(
                snapshot["ea_health_status"], heartbeat, now)
        except (UnicodeDecodeError, json.JSONDecodeError):
            return ReadResult(None, "rusak")
        except (ValueError, KeyError, TypeError):
            return ReadResult(None, "ditolak")
        age = (now - source_ts).total_seconds()
        if age > STALE_SECONDS:
            return ReadResult(None, "basi")
        if age < -FUTURE_SECONDS:
            return ReadResult(None, "masa_depan")
        if fingerprint(snapshot) == self._last_fingerprint():
            return ReadResult(None, "duplikat")
        if not snapshot.get("idempotency_key"):
            snapshot["idempotency_key"] = str(
                uuid.uuid5(_UUID_NS, fingerprint(snapshot)))
        return ReadResult(snapshot, "ok")
