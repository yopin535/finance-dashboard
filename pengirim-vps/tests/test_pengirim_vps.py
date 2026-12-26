#!/usr/bin/env python3
"""Uji luring pengirim VPS lengkap: transport, NTP, pembaca
snapshot, brankas, siklus main. Tanpa jaringan, tanpa kunci
asli, angka dummy. Jalankan: python3 tests/test_pengirim_vps.py"""
import base64
import json
import struct
import sys
import tempfile
import urllib.error
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "pengirim"))
from credential_vault import (LinuxSecretToolVault, VaultEntry,
                              VaultUnavailable, decode_signing_key_input,
                              open_vault)
from main import backoff_seconds, load_config, run_cycle, validate_snapshot_path
from ntp_client import NtpError, build_request, parse_response, query_ntp
from sender import Sender, SenderConfig, SendResult
from snapshot_reader import SnapshotReader, derive_health
from transport_https import HttpsTransport, parse_retry_after

passed = 0
def ok(name):
    global passed
    passed += 1
    print(f"ok - {name}")

NOW = datetime(2026, 12, 19, 0, 0, 30, tzinfo=timezone.utc)

def snapshot(**over):
    base = {
        "schema_version": 1, "rack": "live", "currency": "USC",
        "total_equity": "508000.00", "pl_today": "2552.00",
        "pl_date": "2026-12-19", "ea_health_status": "healthy",
        "ea_last_heartbeat_at": "2026-12-19T00:00:00Z",
        "source_ts": "2026-12-19T00:00:00Z",
    }
    base.update(over)
    return base

# --- transport HTTPS ---
class FakeResp:
    def __init__(self, status, body, headers=None):
        self.status, self._body, self.headers = status, body, headers or {}
    def read(self, n=-1):
        return self._body[:n] if n and n > 0 else self._body
    def __enter__(self):
        return self
    def __exit__(self, *a):
        return False

seen = {}
def opener_ok(req, timeout=None):
    seen["url"], seen["timeout"] = req.full_url, timeout
    seen["headers"] = dict(req.header_items())
    return FakeResp(201, b'{"created":true}')
t = HttpsTransport(opener=opener_ok)
r = t("https://contoh.invalid/functions/v1/sync-summaries",
      {"x-sync-signature": "abc"}, b"{}")
assert r.status == 201 and r.body == {"created": True}
assert seen["timeout"] == 15.0
ok("transport https: POST, timeout eksplisit, badan JSON terurai")

def opener_429(req, timeout=None):
    raise urllib.error.HTTPError(req.full_url, 429, "slow", {"Retry-After": "42"}, None)
r = HttpsTransport(opener=opener_429)("https://contoh.invalid/x", {}, b"{}")
assert r.status == 429 and r.retry_after_seconds == 42.0
assert parse_retry_after("bukan-angka") is None
ok("transport: 429 + Retry-After diteruskan ke backoff")

def opener_tls_fail(req, timeout=None):
    raise urllib.error.URLError("certificate verify failed")
r = HttpsTransport(opener=opener_tls_fail)("https://contoh.invalid/x", {}, b"{}")
assert r.status == 0 and "certificate" not in json.dumps(r.body)
ok("transport: galat TLS -> status 0 generik, tanpa bocoran detail")

for bad_url in ["http://contoh.invalid/x", "https://user:pass@contoh.invalid/x"]:
    try:
        t(bad_url, {}, b"{}")
        raise AssertionError(bad_url)
    except ValueError:
        pass
ok("transport: http dan userinfo di URL ditolak")

# --- NTP ---
t1 = NOW.timestamp()
request = build_request(t1)
def ntp_response(req, offset=0.25):
    packet = bytearray(48)
    packet[0] = 0b00_100_100  # VN4 mode4
    packet[1] = 2
    packet[24:32] = req[40:48]
    def enc(ts):
        sec = int(ts) + 2208988800
        return struct.pack("!II", sec, int((ts - int(ts)) * 2**32))
    packet[32:40] = enc(t1 + offset)
    packet[40:48] = enc(t1 + offset + 0.01)
    return bytes(packet)

result = parse_response(ntp_response(request), request, t1, t1 + 0.02, "uji")
assert abs(result.offset_seconds - 0.245) < 0.01, result
assert result.stratum == 2
ok("ntp: offset SNTP terhitung, stratum terbaca")

bad = bytearray(ntp_response(request)); bad[24] ^= 0xFF
try:
    parse_response(bytes(bad), request, t1, t1, "uji")
    raise AssertionError("originate beda harus ditolak")
except NtpError:
    pass
ok("ntp: originate timestamp tidak cocok ditolak")

class FakeSock:
    def __init__(self, fail=False):
        self.fail = fail
    def settimeout(self, s):
        pass
    def sendto(self, data, addr):
        self.req = data
        if self.fail:
            raise OSError("unreachable")
    def recvfrom(self, n):
        return ntp_response(self.req), ("127.0.0.1", 123)
    def close(self):
        pass

socks = iter([FakeSock(fail=True), FakeSock()])
result = query_ntp(["gagal.invalid", "uji"], clock=lambda: t1,
                   socket_factory=lambda: next(socks))
assert result.server == "uji"
try:
    query_ntp(["gagal.invalid"], clock=lambda: t1,
              socket_factory=lambda: FakeSock(fail=True))
    raise AssertionError("semua gagal harus NtpError")
except NtpError:
    pass
ok("ntp: server gagal dilewati, semua gagal = fail-closed")

# --- pembaca snapshot ---
tmp = Path(tempfile.mkdtemp())
snap_path, state_path = tmp / "snapshot-live.json", tmp / "state.json"
reader = SnapshotReader(snap_path, "live", state_path)
assert reader.read(NOW).reason == "hilang"
snap_path.write_text(json.dumps(snapshot()))
read = reader.read(NOW)
assert read.reason == "ok" and read.snapshot["idempotency_key"]
key1 = read.snapshot["idempotency_key"]
reader.mark_enqueued(read.snapshot)
assert reader.read(NOW).reason == "duplikat"
# restart: pembaca baru, berkas sama -> tetap duplikat, kunci sama
reader2 = SnapshotReader(snap_path, "live", state_path)
assert reader2.read(NOW).reason == "duplikat"
snap_path.write_text(json.dumps(snapshot(
    source_ts="2026-12-19T00:01:00Z", total_equity="508100.00")))
read2 = reader2.read(NOW + timedelta(seconds=60))
assert read2.reason == "ok" and read2.snapshot["idempotency_key"] != key1
ok("snapshot: hilang/duplikat/restart aman, kunci stabil per isi")

snap_path.write_text("{setengah tertulis")
assert reader.read(NOW).reason == "rusak"
snap_path.write_text(json.dumps(snapshot(account_number="123")))
assert reader.read(NOW).reason == "ditolak"
snap_path.write_text(json.dumps(snapshot(source_ts="2026-12-18T23:40:00Z")))
assert reader.read(NOW).reason == "basi"
snap_path.write_text(json.dumps(snapshot(source_ts="2026-12-19T00:10:00Z")))
assert reader.read(NOW).reason == "masa_depan"
snap_path.write_text(json.dumps(snapshot(total_equity="508000")))
assert reader.read(NOW).reason == "ditolak"
ok("snapshot: rusak/field ekstra/basi/masa depan/desimal salah ditolak")

assert derive_health("healthy", "2026-12-18T23:55:00Z", NOW) == "degraded"
assert derive_health("healthy", "2026-12-18T23:40:00Z", NOW) == "offline"
assert derive_health("healthy", None, NOW) == "unknown"
assert derive_health("degraded", "2026-12-19T00:00:20Z", NOW) == "degraded"
ok("kesehatan EA tidak pernah lebih baik dari umur detak (JB-53)")

# --- brankas ---
store = {}
class FakeResult:
    def __init__(self, returncode=0, stdout=""):
        self.returncode, self.stdout = returncode, stdout
def fake_runner(argv, input=None, text=None, capture_output=None):
    assert all("signing" not in a and len(a) < 80 for a in argv), argv
    if argv[1] == "store":
        store["v"] = input
        return FakeResult()
    return FakeResult(stdout=store.get("v", ""))
vault = LinuxSecretToolVault("live", runner=fake_runner)
entry = VaultEntry("123e4567-e89b-12d3-a456-426614174000", b"\x07" * 32)
vault.store(entry)
assert vault.load() == entry
ok("brankas Linux: simpan/baca lewat stdin, kunci tidak di argumen")

encoded = base64.urlsafe_b64encode(b"\x07" * 32).decode().rstrip("=")
assert decode_signing_key_input(encoded) == b"\x07" * 32
for bad_key in ["pendek", base64.urlsafe_b64encode(b"x" * 16).decode()]:
    try:
        decode_signing_key_input(bad_key)
        raise AssertionError(bad_key)
    except ValueError:
        pass
ok("kunci tampil-sekali: base64url tepat 32 byte wajib")

if sys.platform.startswith("linux"):
    try:
        open_vault("live")  # secret-tool mungkin tidak ada di mesin uji
        ok("brankas platform: secret-tool tersedia")
    except VaultUnavailable:
        ok("brankas platform: tanpa secret-tool gagal tertutup, tanpa fallback polos")

# --- config + siklus main ---
cfg_path = tmp / "config-live.json"
cfg_path.write_text(json.dumps({
    "rack": "live", "endpoint": "https://contoh.invalid/sync",
    "snapshot_path": "snapshot-live.json", "queue_path": "antrean.sqlite3",
    "signing_key": "tidak-boleh-di-config",
}))
try:
    load_config(cfg_path)
    raise AssertionError("kredensial di config harus ditolak")
except ValueError:
    pass
cfg_path.write_text(json.dumps({
    "rack": "live", "endpoint": "https://contoh.invalid/sync",
    "snapshot_path": r"C:\Users\uji\AppData\Roaming\MetaQuotes\Terminal\ID-TERMINAL-LIVE\MQL5\Files\snapshot-live.json",
    "queue_path": "antrean.sqlite3",
}))
config = load_config(cfg_path)
assert config["interval_seconds"] == 60 and config["production"] is True
ok("config: kredensial di config ditolak, ritme bawaan 60 detik")

# Jalur snapshot: MQL5/Files per terminal (bukti demo pemilik),
# Common Files ditolak, produksi relatif ditolak.
validate_snapshot_path(
    r"C:\Users\uji\AppData\Roaming\MetaQuotes\Terminal\ABC\MQL5\Files\snapshot-live.json", True)
validate_snapshot_path("/home/uji/MetaQuotes/Terminal/ABC/MQL5/Files/snapshot-live.json", True)
validate_snapshot_path(r"\\server\share\Terminal\ABC\MQL5\Files\snapshot-live.json", True)
validate_snapshot_path("snapshot-live.json", False)  # dummy non-produksi
for bad_path, production in [
    (r"C:\Users\uji\AppData\Roaming\MetaQuotes\Terminal\Common\Files\snapshot-live.json", True),
    (r"C:\Users\uji\AppData\Roaming\MetaQuotes\Terminal\Common Files\snapshot-live.json", False),
    ("snapshot-live.json", True),
    (r"MQL5\Files\snapshot-live.json", True),
    (r"C:\snapshot\snapshot-live.json", True),
]:
    try:
        validate_snapshot_path(bad_path, production)
        raise AssertionError(bad_path)
    except ValueError:
        pass
ok("config snapshot_path: MQL5/Files per terminal diterima, Common Files + relatif produksi ditolak")

# Pengetatan catatan Itaking: pola Terminal/<id> persis di ekor,
# segmen . / .. dan subfolder sesudah Files ditolak.
for bad_path in [
    r"C:\Users\uji\MetaQuotes\MQL5\Files\snapshot-live.json",
    r"C:\Users\uji\MetaQuotes\Terminal\Common\MQL5\Files\snapshot-live.json",
    r"C:\Users\uji\MetaQuotes\Terminal\ABC\MQL5\Files\..\snapshot-live.json",
    r"C:\Users\uji\MetaQuotes\Terminal\ABC\MQL5\Files\sub\snapshot-live.json",
    r"C:\Users\uji\MetaQuotes\Terminal\ABC\..\Terminal\ABC\MQL5\Files\snapshot-live.json",
    r"C:\Users\uji\MetaQuotes\Terminal\ABC\MQL5\Files\snapshot-live.txt",
    "/home/uji/MetaQuotes/Terminal/ABC/MQL5/Files/./snapshot-live.json",
]:
    try:
        validate_snapshot_path(bad_path, True)
        raise AssertionError(bad_path)
    except ValueError:
        pass
ok("config snapshot_path pengetatan: Terminal/<id> persis, .. / . / subfolder ditolak")

snap_path.write_text(json.dumps(snapshot()))
state_path.unlink(missing_ok=True)
sent = []
sender = Sender(
    SenderConfig(rack="live", endpoint=config["endpoint"],
                 credential_id=entry.credential_id,
                 signing_key=entry.signing_key,
                 queue_path=Path(config["queue_path"]), production=True),
    lambda u, h, r: sent.append(r) or SendResult(201),
    clock=lambda: NOW.timestamp())
reader = SnapshotReader(snap_path, "live", Path(config["state_path"]))
from ntp_client import NtpResult
outcome = run_cycle(config, sender, reader,
                    ntp_query=lambda servers: NtpResult(
                        NOW.timestamp(), 0.0, "uji", 2, 0.01), now=NOW)
assert outcome == "selesai" and len(sent) == 1 and sender.pending() == 0
# siklus kedua berkas sama: duplikat, tidak kirim ulang
outcome = run_cycle(config, sender, reader,
                    ntp_query=lambda servers: NtpResult(
                        NOW.timestamp(), 0.0, "uji", 2, 0.01), now=NOW)
assert outcome == "selesai" and len(sent) == 1
ok("siklus main: NTP+snapshot+antre+kirim sekali, duplikat tidak diulang")

def ntp_down(servers):
    raise NtpError("mati")
snap_path.write_text(json.dumps(snapshot(
    source_ts="2026-12-19T00:01:00Z", total_equity="508200.00")))
outcome = run_cycle(config, sender, reader, ntp_query=ntp_down, now=NOW)
assert outcome == "lewati" and len(sent) == 1
ok("siklus main: NTP gagal = tidak mengirim (fail-closed)")

assert backoff_seconds(1, retry_after=120) >= 120
assert backoff_seconds(20) <= 300 * 1.25
ok("backoff: menghormati Retry-After, berbatas atas")

print(f"\n{passed} uji lulus")
