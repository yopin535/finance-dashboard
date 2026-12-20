#!/usr/bin/env python3
"""Brankas kredensial pengirim: kunci tanda tangan per rak.

Kredensial (credential_id + signing_key 32 byte) TIDAK PERNAH
ada di kode, berkas konfigurasi, .set EA, variabel lingkungan,
argumen baris perintah, log, Discord, atau Drive. Pemilik
memasukkannya sekali lewat pasang.py --simpan-kredensial
(prompt tersembunyi) ke brankas OS akun layanan pengirim:

- Windows (VPS MT5 pada umumnya): DPAPI terikat akun pengguna
  layanan (CryptProtectData), ciphertext di berkas vault.
  Hanya akun layanan yang sama di mesin yang sama bisa
  membukanya; menyalin berkas ke mesin/akun lain tidak berguna.
- Linux: Secret Service lewat `secret-tool` (libsecret);
  rahasia lewat stdin, tidak pernah lewat argumen (terlihat
  di daftar proses).
- Platform lain / alat tidak ada: GAGAL TERTUTUP. Tidak ada
  fallback teks polos, tidak ada fallback variabel lingkungan.

Satu entri per rak: layanan `bakasuki-pengirim-<rak>`, jadi
rotasi/pencabutan satu rak tidak menyentuh rak lain.
"""
from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional


class VaultUnavailable(Exception):
    pass


@dataclass
class VaultEntry:
    credential_id: str
    signing_key: bytes  # 32 byte mentah

    def __post_init__(self) -> None:
        if not self.credential_id or not isinstance(self.credential_id, str):
            raise ValueError("credential_id wajib teks")
        if not isinstance(self.signing_key, (bytes, bytearray)) \
                or len(self.signing_key) != 32:
            raise ValueError("signing_key wajib 32 byte mentah")
        self.signing_key = bytes(self.signing_key)


def encode_entry(entry: VaultEntry) -> str:
    return json.dumps({
        "credential_id": entry.credential_id,
        "signing_key_b64url": base64.urlsafe_b64encode(
            entry.signing_key).decode().rstrip("="),
    }, separators=(",", ":"))


def decode_entry(text: str) -> VaultEntry:
    data = json.loads(text)
    raw = data["signing_key_b64url"]
    raw += "=" * (-len(raw) % 4)
    return VaultEntry(data["credential_id"],
                      base64.urlsafe_b64decode(raw))


def decode_signing_key_input(text: str) -> bytes:
    """Terima kunci tampil-sekali base64url dari issue endpoint."""
    cleaned = text.strip()
    cleaned += "=" * (-len(cleaned) % 4)
    try:
        key = base64.urlsafe_b64decode(cleaned)
    except Exception as exc:
        raise ValueError("kunci bukan base64url yang sah") from exc
    if len(key) != 32:
        raise ValueError("kunci harus terdekode tepat 32 byte")
    return key


class WindowsDpapiVault:
    """Ciphertext DPAPI di berkas; hanya akun layanan yang sama."""

    def __init__(self, path: Path) -> None:
        if sys.platform != "win32":
            raise VaultUnavailable("DPAPI hanya di Windows")
        self.path = Path(path)

    @staticmethod
    def _crypt(data: bytes, protect: bool) -> bytes:
        import ctypes
        from ctypes import wintypes

        class Blob(ctypes.Structure):
            _fields_ = [("cbData", wintypes.DWORD),
                        ("pbData", ctypes.POINTER(ctypes.c_char))]

        crypt32 = ctypes.windll.crypt32
        kernel32 = ctypes.windll.kernel32
        buf = ctypes.create_string_buffer(data, len(data))
        blob_in = Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char)))
        blob_out = Blob()
        func = crypt32.CryptProtectData if protect else crypt32.CryptUnprotectData
        # CRYPTPROTECT_UI_FORBIDDEN = 0x1: tanpa UI, gagal bila
        # akun layanan tidak bisa membuka.
        ok = func(ctypes.byref(blob_in), None, None, None, None, 0x1,
                  ctypes.byref(blob_out))
        if not ok:
            raise VaultUnavailable("DPAPI gagal (akun layanan berbeda?)")
        try:
            return ctypes.string_at(blob_out.pbData, blob_out.cbData)
        finally:
            kernel32.LocalFree(blob_out.pbData)

    def store(self, entry: VaultEntry) -> None:
        ciphertext = self._crypt(encode_entry(entry).encode(), True)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = Path(str(self.path) + ".tmp")
        tmp.write_bytes(ciphertext)
        os.replace(tmp, self.path)

    def load(self) -> VaultEntry:
        try:
            ciphertext = self.path.read_bytes()
        except FileNotFoundError as exc:
            raise VaultUnavailable(
                "brankas kosong: jalankan pasang.py "
                "--simpan-kredensial sebagai akun layanan") from exc
        return decode_entry(self._crypt(ciphertext, False).decode())


class LinuxSecretToolVault:
    """Secret Service (GNOME Keyring/KWallet) lewat secret-tool."""

    def __init__(self, rack: str,
                 runner: Optional[Callable] = None) -> None:
        self.service = f"bakasuki-pengirim-{rack}"
        self._runner = runner or subprocess.run
        if runner is None and shutil.which("secret-tool") is None:
            raise VaultUnavailable(
                "secret-tool tidak ada (pasang libsecret-tools); "
                "tanpa brankas OS pengirim menolak jalan")

    def store(self, entry: VaultEntry) -> None:
        result = self._runner(
            ["secret-tool", "store", "--label", self.service,
             "service", self.service],
            input=encode_entry(entry), text=True, capture_output=True)
        if result.returncode != 0:
            raise VaultUnavailable("secret-tool store gagal")

    def load(self) -> VaultEntry:
        result = self._runner(
            ["secret-tool", "lookup", "service", self.service],
            text=True, capture_output=True)
        if result.returncode != 0 or not result.stdout.strip():
            raise VaultUnavailable(
                "brankas kosong: jalankan pasang.py "
                "--simpan-kredensial sebagai akun layanan")
        return decode_entry(result.stdout.strip())


def open_vault(rack: str, vault_path: Optional[Path] = None):
    if rack not in ("live", "uji_demo"):
        raise ValueError("rack harus live atau uji_demo")
    if sys.platform == "win32":
        if vault_path is None:
            raise VaultUnavailable("vault_path wajib di Windows")
        return WindowsDpapiVault(vault_path)
    if sys.platform.startswith("linux"):
        return LinuxSecretToolVault(rack)
    raise VaultUnavailable(
        f"brankas OS belum didukung di {sys.platform}; "
        "tidak ada fallback teks polos")
