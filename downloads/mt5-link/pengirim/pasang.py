#!/usr/bin/env python3
"""Alat pasang pengirim VPS, dijalankan PEMILIK di VPS sebagai
akun layanan pengirim. Saori tidak menjalankan ini di mesin
mana pun dan tidak pernah menerima kredensialnya.

  python3 pasang.py --config config-live.json --simpan-kredensial
      Prompt tersembunyi credential_id + kunci tanda tangan
      tampil-sekali (base64url) dari issue-sync-credential,
      disimpan ke brankas OS rak itu, lalu dibaca ulang untuk
      verifikasi tanpa menampilkan nilainya.

  python3 pasang.py --config config-live.json --cek
      Pemeriksaan siap-jalan tanpa mengirim apa pun: config
      sah, brankas terbaca akun ini, snapshot terbaca/valid
      (atau alasan tidak), acuan NTP terjangkau + selisih jam,
      antrean bisa dibuat izin 0600. Tidak mencetak kredensial
      dan tidak mencetak isi keuangan.
"""
from __future__ import annotations

import argparse
import getpass
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from credential_vault import (VaultEntry, VaultUnavailable,
                              decode_signing_key_input, open_vault)
from main import load_config
from ntp_client import NtpError, query_ntp
from snapshot_reader import SnapshotReader


def simpan_kredensial(config: dict) -> int:
    print(f"Rak: {config['rack']}  Endpoint: {config['endpoint']}")
    print("Masukkan kredensial rak ini dari penerbitan sekali-tampil. "
          "Nilai tidak ditampilkan dan tidak ditulis ke berkas polos.")
    credential_id = input("credential_id: ").strip()
    signing_key_text = getpass.getpass("kunci tanda tangan (base64url): ")
    try:
        entry = VaultEntry(credential_id,
                           decode_signing_key_input(signing_key_text))
        vault = open_vault(config["rack"], Path(config["vault_path"]))
        vault.store(entry)
        readback = vault.load()
    except (ValueError, VaultUnavailable) as exc:
        print(f"gagal: {exc}", file=sys.stderr)
        return 2
    if readback.credential_id != entry.credential_id \
            or readback.signing_key != entry.signing_key:
        print("gagal: baca ulang brankas tidak cocok", file=sys.stderr)
        return 2
    print(f"tersimpan di brankas OS untuk rak {config['rack']} "
          "dan terbaca ulang oleh akun ini. Nilai tidak ditampilkan.")
    return 0


def cek(config: dict) -> int:
    ok = True
    print(f"config: rak={config['rack']} interval={config['interval_seconds']}s "
          f"produksi={config['production']}")
    try:
        open_vault(config["rack"], Path(config["vault_path"])).load()
        print("brankas: terbaca oleh akun ini (nilai tidak ditampilkan)")
    except (ValueError, VaultUnavailable) as exc:
        ok = False
        print(f"brankas: BELUM SIAP — {exc}")
    reader = SnapshotReader(Path(config["snapshot_path"]), config["rack"],
                            Path(config["state_path"]))
    read = reader.read()
    print(f"snapshot: {read.reason}"
          + (" (valid, siap antre)" if read.snapshot else ""))
    if config["production"]:
        try:
            ntp = query_ntp(config["ntp_servers"])
            skew = abs(time.time() - ntp.reference_unix)
            print(f"ntp: {ntp.server} stratum={ntp.stratum} "
                  f"selisih_jam={skew:.2f}s "
                  f"({'OK' if skew <= 300 else 'MELENCENG >5 MENIT'})")
            ok = ok and skew <= 300
        except NtpError as exc:
            ok = False
            print(f"ntp: BELUM SIAP — {exc}")
    print("siap jalan" if ok else "belum siap (lihat di atas)")
    return 0 if ok else 2


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Pasang pengirim VPS")
    parser.add_argument("--config", required=True)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--simpan-kredensial", action="store_true")
    group.add_argument("--cek", action="store_true")
    args = parser.parse_args(argv)
    try:
        config = load_config(Path(args.config))
    except (ValueError, OSError) as exc:
        print(f"config tidak sah: {exc}", file=sys.stderr)
        return 2
    return simpan_kredensial(config) if args.simpan_kredensial else cek(config)


if __name__ == "__main__":
    raise SystemExit(main())
