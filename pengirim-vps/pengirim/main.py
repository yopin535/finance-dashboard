#!/usr/bin/env python3
"""Loop utama pengirim VPS: satu proses = satu rak.

Siklus tiap `interval_seconds` (bawaan 60, ritme terkunci
Paint): acuan NTP -> baca snapshot EA -> antrekan (kunci
idempotensi tersimpan dulu) -> flush HTTPS HMAC. Kegagalan
jaringan/5xx/429: backoff eksponensial + jitter, menghormati
Retry-After, kunci yang sama pada retry. NTP gagal, snapshot
rusak/hilang/basi: siklus dilewati tanpa mengarang data.
Berhenti total (401/403/conflict/jam melenceng): proses keluar
kode 2 supaya penjadwal/manusia melihatnya, tidak menghantam
server diam-diam.

Konfigurasi JSON hanya berisi hal bukan-rahasia (rak, endpoint,
jalur berkas, interval, server NTP). Kredensial hanya dari
brankas OS (credential_vault.py). Log hanya waktu/rak/hasil/
kunci idempotensi; tanpa isi keuangan, tanpa kredensial.

Jalankan sebagai akun layanan hak paling kecil:
  python3 main.py --config config-live.json
  python3 main.py --config config-live.json --sekali   (uji dummy)
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from credential_vault import VaultUnavailable, open_vault
from ntp_client import DEFAULT_SERVERS, NtpError, query_ntp
from sender import Sender, SenderConfig
from snapshot_reader import SnapshotReader
from transport_https import HttpsTransport

CONFIG_KEYS = {"rack", "endpoint", "snapshot_path", "queue_path",
               "state_path", "vault_path", "interval_seconds",
               "ntp_servers", "production"}


def _path_segments(value: str) -> list[str]:
    """Pecah jalur Windows/POSIX tanpa bergantung platform host."""
    return [part.strip().casefold() for part in re.split(r"[\\/]+", str(value).strip().strip('\"')) if part.strip()]


def validate_snapshot_path(value: str, production: bool) -> None:
    r"""Snapshot EA berada di MQL5/Files per terminal, bukan Common Files.

    Bukti demo pemilik 19 Des 2026: EA menulis ke folder
    MQL5\Files milik terminalnya. Common Files ditolak pada
    semua mode agar konfigurasi lama tidak diam-diam salah
    alamat. Mode produksi juga wajib jalur absolut yang
    berakhir persis Terminal/<id-terminal>/MQL5/Files/<berkas>.json
    (catatan validasi Itaking 19 Des 2026): tanpa segmen . atau
    .. di mana pun, tanpa subfolder sesudah Files, id terminal
    tidak kosong dan bukan Common. Mode dummy non-produksi
    tetap boleh memakai berkas lokal relatif.
    """
    raw = str(value).strip()
    segments = _path_segments(raw)
    pairs = list(zip(segments, segments[1:]))
    if "common files" in segments or ("common", "files") in pairs:
        raise ValueError(
            "snapshot_path tidak boleh menunjuk Common Files; "
            r"pakai ...\MetaQuotes\Terminal\<id-terminal>\MQL5\Files\...")
    if not production:
        return
    windows_absolute = bool(re.match(r"^[A-Za-z]:[\\/]", raw))
    unc_absolute = bool(re.match(r"^\\\\[^\\/]+[\\/][^\\/]+", raw))
    posix_absolute = raw.startswith("/")
    if not (windows_absolute or unc_absolute or posix_absolute):
        raise ValueError(
            "snapshot_path produksi wajib jalur absolut ke "
            "MQL5/Files per terminal, bukan nama berkas relatif")
    if any(segment in (".", "..") for segment in segments):
        raise ValueError(
            "snapshot_path produksi tidak boleh memuat segmen "
            ". atau ..; tulis jalur Terminal/<id-terminal>/MQL5/Files "
            "apa adanya")
    tail = segments[-5:]
    if (len(segments) < 5 or tail[0] != "terminal"
            or tail[1] in ("", "common", "common files")
            or tail[2] != "mql5" or tail[3] != "files"
            or not tail[4].endswith(".json") or tail[4] == ".json"):
        raise ValueError(
            "snapshot_path produksi wajib berakhir persis "
            r"Terminal\<id-terminal>\MQL5\Files\<berkas>.json "
            "tanpa subfolder sesudah Files")


def load_config(path: Path) -> dict:
    config = json.loads(Path(path).read_text())
    if not isinstance(config, dict):
        raise ValueError("config harus objek JSON")
    unknown = set(config) - CONFIG_KEYS
    if unknown:
        # Menolak kunci asing juga menolak kredensial yang
        # tidak sengaja ditulis ke config.
        raise ValueError(f"kunci config tidak dikenal: {sorted(unknown)}")
    for key in ("rack", "endpoint", "snapshot_path", "queue_path"):
        if not config.get(key):
            raise ValueError(f"config wajib: {key}")
    if config["rack"] not in ("live", "uji_demo"):
        raise ValueError("rack harus live atau uji_demo")
    if not str(config["endpoint"]).startswith("https://"):
        raise ValueError("endpoint wajib https")
    interval = int(config.get("interval_seconds", 60))
    if not 30 <= interval <= 300:
        raise ValueError("interval_seconds harus 30..300 (ritme 60)")
    config["interval_seconds"] = interval
    config.setdefault("production", True)
    validate_snapshot_path(config["snapshot_path"], bool(config["production"]))
    config.setdefault("ntp_servers", list(DEFAULT_SERVERS))
    base = Path(path).parent
    for key in ("snapshot_path", "queue_path", "state_path", "vault_path"):
        if key == "snapshot_path" and config["production"]:
            continue  # jalur absolut Windows/UNC/POSIX dipertahankan apa adanya
        if config.get(key) and not Path(config[key]).is_absolute():
            config[key] = str(base / config[key])
    config.setdefault("state_path", config["queue_path"] + ".state.json")
    config.setdefault("vault_path", str(base / f"vault-{config['rack']}.dpapi"))
    return config


def _log(line: str) -> None:
    print(line, flush=True)


def build_sender(config: dict, transport=None) -> Sender:
    entry = open_vault(config["rack"], Path(config["vault_path"])).load()
    sender_config = SenderConfig(
        rack=config["rack"],
        endpoint=config["endpoint"],
        credential_id=entry.credential_id,
        signing_key=entry.signing_key,
        queue_path=Path(config["queue_path"]),
        production=bool(config["production"]),
    )
    return Sender(sender_config, transport or HttpsTransport(), log=_log)


def run_cycle(config: dict, sender: Sender, reader: SnapshotReader,
              ntp_query=query_ntp, now: datetime = None) -> str:
    """Satu siklus; mengembalikan selesai|retry|berhenti|lewati."""
    reference = None
    if config["production"]:
        try:
            result = ntp_query(config["ntp_servers"])
            reference = result.reference_unix
        except NtpError:
            stamp = datetime.now(timezone.utc).isoformat()
            _log(f"{stamp} rack={config['rack']} hasil=ntp_gagal_tidak_kirim kunci=-")
            return "lewati"
    read = reader.read(now)
    if read.snapshot is not None:
        sender.enqueue(read.snapshot)
        reader.mark_enqueued(read.snapshot)
    elif read.reason not in ("duplikat",):
        stamp = datetime.now(timezone.utc).isoformat()
        _log(f"{stamp} rack={config['rack']} hasil=snapshot_{read.reason} kunci=-")
    return sender.flush(reference_unix=reference)


def backoff_seconds(attempt: int, retry_after=None,
                    rng: random.Random = random) -> float:
    delay = min(300.0, 5.0 * (2 ** min(attempt, 6)))
    delay += rng.uniform(0, delay * 0.25)  # jitter
    if retry_after:
        delay = max(delay, float(retry_after))
    return delay


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Pengirim ringkasan VPS")
    parser.add_argument("--config", required=True)
    parser.add_argument("--sekali", action="store_true",
                        help="satu siklus lalu keluar (uji dummy)")
    args = parser.parse_args(argv)
    try:
        config = load_config(Path(args.config))
        sender = build_sender(config)
    except (ValueError, VaultUnavailable, OSError) as exc:
        print(f"pengirim tidak bisa mulai: {exc}", file=sys.stderr)
        return 2
    reader = SnapshotReader(Path(config["snapshot_path"]), config["rack"],
                            Path(config["state_path"]))
    attempt = 0
    while True:
        outcome = run_cycle(config, sender, reader)
        if outcome == "berhenti" or sender.halted:
            print(f"pengirim berhenti total: {sender.halted}; "
                  "periksa kredensial/jam sebelum menjalankan lagi",
                  file=sys.stderr)
            return 2
        if args.sekali:
            return 0
        if outcome == "retry":
            attempt += 1
            delay = backoff_seconds(attempt, sender.last_retry_after_seconds)
        else:
            attempt = 0
            delay = config["interval_seconds"]
        time.sleep(delay)


if __name__ == "__main__":
    raise SystemExit(main())
