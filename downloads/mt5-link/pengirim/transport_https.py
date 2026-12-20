#!/usr/bin/env python3
"""Transport HTTPS produksi untuk pengirim VPS (JB-48).

- Hanya https, host wajib ada, tanpa userinfo di URL, tanpa
  fallback http.
- TLS >= 1.2, verifikasi sertifikat + nama host penuh memakai
  trust store OS. Tidak ada opsi abaikan galat sertifikat.
- Redirect TIDAK diikuti: endpoint ingest yang menjawab 3xx
  adalah kesalahan konfigurasi; mengikuti redirect bisa
  mengirim header HMAC ke host lain.
- Timeout eksplisit; badan respons dibatasi 64 KiB dan hanya
  diurai sebagai JSON bila memungkinkan.
- Retry-After (detik atau tanggal HTTP) diteruskan ke loop
  utama lewat SendResult.retry_after_seconds.
- Galat jaringan/TLS/timeout -> SendResult(0) dengan nama jenis
  galat saja (tanpa URL, tanpa header, tanpa isi keuangan),
  supaya antrean mencoba lagi dengan kunci idempotensi sama.
"""
from __future__ import annotations

import json
import ssl
import urllib.error
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Callable, Optional
from urllib.parse import urlsplit

from sender import SendResult

MAX_RESPONSE_BYTES = 64 * 1024


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None  # 3xx naik sebagai HTTPError, tidak diikuti


def _tls_context() -> ssl.SSLContext:
    ctx = ssl.create_default_context()  # verifikasi sertifikat+host
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    return ctx


def parse_retry_after(value: Optional[str],
                      now: Optional[datetime] = None) -> Optional[float]:
    if not value:
        return None
    value = value.strip()
    if value.isdigit():
        return float(value)
    try:
        when = parsedate_to_datetime(value)
    except (TypeError, ValueError):
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=timezone.utc)
    now = now or datetime.now(timezone.utc)
    return max(0.0, (when - now).total_seconds())


class HttpsTransport:
    """Callable (url, headers, raw) -> SendResult, sesuai sender."""

    def __init__(self, timeout_seconds: float = 15.0,
                 opener: Optional[Callable] = None) -> None:
        if timeout_seconds <= 0:
            raise ValueError("timeout harus positif")
        self.timeout = timeout_seconds
        # opener disuntik hanya untuk uji luring; produksi None.
        self._opener = opener or urllib.request.build_opener(
            urllib.request.HTTPSHandler(context=_tls_context()),
            _NoRedirect(),
        ).open

    def __call__(self, url: str, headers: dict, raw: bytes) -> SendResult:
        parts = urlsplit(url)
        if parts.scheme != "https" or not parts.hostname:
            raise ValueError("endpoint wajib https dengan host")
        if parts.username or parts.password:
            raise ValueError("endpoint tidak boleh memuat userinfo")
        request = urllib.request.Request(
            url, data=raw, method="POST",
            headers={**headers, "user-agent": "bakasuki-pengirim/1"},
        )
        try:
            with self._opener(request, timeout=self.timeout) as resp:
                return self._result(resp.status, resp.headers,
                                    resp.read(MAX_RESPONSE_BYTES + 1))
        except urllib.error.HTTPError as exc:
            # 3xx (redirect ditolak), 401/403/409/429/5xx: status
            # diteruskan apa adanya ke logika antrean sender.
            try:
                body = exc.read(MAX_RESPONSE_BYTES + 1)
            except Exception:
                body = b""
            return self._result(exc.code, exc.headers, body)
        except Exception as exc:  # URLError, SSLError, timeout, OSError
            return SendResult(0, {"error": type(exc).__name__})

    @staticmethod
    def _result(status: int, headers, body: bytes) -> SendResult:
        parsed: dict = {}
        if body and len(body) <= MAX_RESPONSE_BYTES:
            try:
                data = json.loads(body.decode("utf-8"))
                if isinstance(data, dict):
                    parsed = data
            except (UnicodeDecodeError, json.JSONDecodeError):
                parsed = {}
        retry_after = None
        if headers is not None:
            retry_after = parse_retry_after(headers.get("Retry-After"))
        return SendResult(status, parsed, retry_after)
