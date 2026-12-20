#!/usr/bin/env python3
"""Klien SNTP stdlib: acuan jam tepercaya untuk mode produksi.

Pengirim produksi menolak mengirim tanpa acuan jam (sender.py);
modul ini menyuplainya tiap siklus. Gagal semua server =
NtpError dan loop utama TIDAK mengirim pada siklus itu
(fail-closed), bukan memakai jam lokal yang belum terbukti.

Validasi jawaban: mode server/broadcast (4/5), stratum 1..15,
originate timestamp sama persis dengan transmit timestamp
permintaan (anti jawaban basi/palsu sederhana), transmit
timestamp server tidak nol. Offset dihitung rumus SNTP baku
theta = ((t2-t1) + (t3-t4)) / 2; reference_unix = jam lokal
saat terima + theta.

Catatan jujur: SNTP tanpa autentikasi (NTS) bisa diserang di
jaringan; pertahanan utamanya tetap NTP OS yang tersinkron di
VPS + jendela HMAC +-5 menit di server. Modul ini adalah
pemeriksa silang fail-closed, bukan pengganti sinkronisasi OS.
"""
from __future__ import annotations

import socket
import struct
import time
from dataclasses import dataclass
from typing import Callable, Iterable, Optional

NTP_EPOCH_DELTA = 2208988800  # detik 1900 -> 1970
DEFAULT_SERVERS = ("pool.ntp.org", "time.google.com", "time.cloudflare.com")


class NtpError(Exception):
    pass


@dataclass
class NtpResult:
    reference_unix: float
    offset_seconds: float
    server: str
    stratum: int
    round_trip_seconds: float


def _to_ntp(unix_ts: float) -> bytes:
    seconds = int(unix_ts) + NTP_EPOCH_DELTA
    fraction = int((unix_ts - int(unix_ts)) * 2**32)
    return struct.pack("!II", seconds & 0xFFFFFFFF, fraction)


def _from_ntp(data: bytes) -> float:
    seconds, fraction = struct.unpack("!II", data)
    return seconds - NTP_EPOCH_DELTA + fraction / 2**32


def build_request(unix_ts: float) -> bytes:
    packet = bytearray(48)
    packet[0] = 0b00_100_011  # LI=0, VN=4, Mode=3 (client)
    packet[40:48] = _to_ntp(unix_ts)
    return bytes(packet)


def parse_response(data: bytes, request: bytes, t1: float,
                   t4: float, server: str) -> NtpResult:
    if len(data) < 48:
        raise NtpError("jawaban NTP terlalu pendek")
    mode = data[0] & 0b111
    if mode not in (4, 5):
        raise NtpError(f"mode NTP bukan server: {mode}")
    stratum = data[1]
    if stratum == 0 or stratum > 15:
        raise NtpError(f"stratum NTP tidak sah: {stratum}")
    if data[24:32] != request[40:48]:
        raise NtpError("originate timestamp tidak cocok")
    t2 = _from_ntp(data[32:40])  # server receive
    t3 = _from_ntp(data[40:48])  # server transmit
    if t3 <= 0:
        raise NtpError("transmit timestamp server nol")
    offset = ((t2 - t1) + (t3 - t4)) / 2
    return NtpResult(
        reference_unix=t4 + offset,
        offset_seconds=offset,
        server=server,
        stratum=stratum,
        round_trip_seconds=max(0.0, (t4 - t1) - (t3 - t2)),
    )


def query_ntp(servers: Iterable[str] = DEFAULT_SERVERS,
              timeout_seconds: float = 3.0,
              clock: Callable[[], float] = time.time,
              socket_factory: Optional[Callable] = None) -> NtpResult:
    """Coba server satu per satu; semua gagal -> NtpError."""
    errors = []
    for server in servers:
        sock = None
        try:
            factory = socket_factory or (
                lambda: socket.socket(socket.AF_INET, socket.SOCK_DGRAM))
            sock = factory()
            sock.settimeout(timeout_seconds)
            t1 = clock()
            request = build_request(t1)
            sock.sendto(request, (server, 123))
            data, _addr = sock.recvfrom(512)
            t4 = clock()
            return parse_response(data, request, t1, t4, server)
        except Exception as exc:  # jaringan/validasi: coba berikutnya
            errors.append(f"{server}:{type(exc).__name__}")
        finally:
            if sock is not None:
                try:
                    sock.close()
                except Exception:
                    pass
    raise NtpError("semua server NTP gagal (" + ", ".join(errors) + ")")
