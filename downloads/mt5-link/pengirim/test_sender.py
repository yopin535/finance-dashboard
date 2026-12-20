#!/usr/bin/env python3
"""Uji luring pengirim revisi1: python3 tests/test_sender.py
Tanpa jaringan (transport suntikan), tanpa kunci asli, angka dummy."""
import hashlib
import hmac
import json
import os
import stat
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "pengirim"))
from sender import Sender, SenderConfig, SendResult, auth_headers

NOW = 1797555630.0  # 2026-12-18T01:00:30Z
DUMMY_KEY = b"\x07" * 32
passed = 0


def ok(name):
    global passed
    passed += 1
    print(f"ok - {name}")


def snapshot(**over):
    base = {
        "schema_version": 1,
        "rack": "live",
        "currency": "USC",
        "total_equity": "508000.00",
        "pl_today": "2552.00",
        "pl_date": "2026-12-18",
        "ea_health_status": "healthy",
        "ea_last_heartbeat_at": "2026-12-18T00:59:30Z",
        "source_ts": "2026-12-18T01:00:00Z",
    }
    base.update(over)
    return base


def make_sender(transport, logs=None, **cfg):
    tmp = tempfile.mkdtemp()
    cfg.setdefault("signing_key", DUMMY_KEY)
    config = SenderConfig(
        rack="live",
        endpoint="https://contoh.invalid/functions/v1/sync-summaries",
        credential_id="123e4567-e89b-12d3-a456-426614174000",
        queue_path=Path(tmp) / "antrean.sqlite3",
        **cfg,
    )
    return Sender(config, transport, clock=lambda: NOW,
                  log=(logs.append if logs is not None else lambda s: None))


# JB-45: kunci disimpan sebelum kirim, retry kunci sama
sent = []
def flaky(url, headers, raw):
    sent.append(json.loads(raw)["idempotency_key"])
    return SendResult(0) if len(sent) == 1 else SendResult(200, {"duplicate": True})

s = make_sender(flaky)
key = s.enqueue(snapshot())
s.flush()
assert s.pending() == 1
s.flush()
assert sent == [key, key] and s.pending() == 0
ok("JB-45 retry memakai idempotency_key yang sama persis")

# duplicate/stale selesai; conflict & 401/403 berhenti total
for status, body, halted in [
    (200, {"stale": True}, None),
    (409, {}, "conflict"),
    (401, {}, "http_401"),
    (403, {}, "http_403"),
]:
    s = make_sender(lambda u, h, r, st=status, b=body: SendResult(st, b))
    s.enqueue(snapshot())
    s.flush()
    assert s.halted == halted, (status, s.halted)
ok("JB-46 stale dibuang; conflict/401/403 berhenti total")

# JB-50: antrean basi >15 menit dibuang tanpa dikirim
calls = []
s = make_sender(lambda u, h, r: calls.append(r) or SendResult(201))
s.enqueue(snapshot(source_ts="2026-12-18T00:40:00Z"))
s.flush()
assert calls == [] and s.pending() == 0
ok("JB-50 antrean basi >15 menit dibuang, tidak dikirim")

# JB-47: jam melenceng >5 menit berhenti
s = make_sender(lambda u, h, r: SendResult(201))
s.enqueue(snapshot())
s.flush(reference_unix=NOW + 301)
assert s.halted == "jam_melenceng" and s.pending() == 1
ok("JB-47 jam melenceng >5 menit: berhenti, tidak mengirim")

# allowlist + rak lain ditolak sisi pengirim
s = make_sender(lambda u, h, r: SendResult(201))
for bad in [snapshot(owner_profile_id="x"), snapshot(rack="uji_demo"),
            snapshot(account_number="123")]:
    try:
        s.enqueue(bad)
        raise AssertionError("seharusnya ditolak")
    except ValueError:
        pass
ok("JB-39/41 field ekstra + rak lain ditolak pengirim")

# JB-43: header HMAC saja, cocok hitungan mandiri; log bersih
logs = []
cfg = SenderConfig(
    rack="live", endpoint="https://contoh.invalid/x",
    credential_id="123e4567-e89b-12d3-a456-426614174000",
    signing_key=DUMMY_KEY, queue_path=Path(tempfile.mkdtemp()) / "q.db")
raw = b'{"rack":"live"}'
headers = auth_headers(cfg, raw, int(NOW))
expected = hmac.new(DUMMY_KEY, f"{int(NOW)}.".encode() + raw,
                    hashlib.sha256).hexdigest()
assert headers["x-sync-signature"] == expected
assert "x-sync-credential" not in headers
s = make_sender(lambda u, h, r: SendResult(201), logs=logs)
s.enqueue(snapshot())
s.flush()
assert all("508000" not in line for line in logs)
ok("JB-43/49 HMAC benar tanpa header bearer; log tanpa isi keuangan")

# Tanpa bearer: bearer_secret bukan lagi parameter; signing_key wajib 32 byte
for kwargs in [dict(bearer_secret="dummy"), dict(signing_key=None),
               dict(signing_key=b"pendek"), dict(signing_key="bukan-bytes")]:
    try:
        SenderConfig(rack="live", endpoint="https://contoh.invalid/x",
                     credential_id="123e4567-e89b-12d3-a456-426614174000",
                     **kwargs)
        raise AssertionError(f"seharusnya ditolak: {kwargs}")
    except (ValueError, TypeError):
        pass
ok("mode bearer dihapus: signing_key 32 byte wajib")

# JB-48: endpoint http ditolak sejak konfigurasi
try:
    SenderConfig(rack="live", endpoint="http://contoh.invalid/x",
                 credential_id="123e4567-e89b-12d3-a456-426614174000",
                 signing_key=DUMMY_KEY)
    raise AssertionError("seharusnya ditolak")
except ValueError:
    pass
ok("JB-48 endpoint http ditolak sejak konfigurasi")

# Izin berkas antrean 0600 (termasuk -wal/-shm bila ada)
if os.name == "posix":
    s = make_sender(lambda u, h, r: SendResult(201))
    s.enqueue(snapshot())
    s.flush()
    queue = Path(s.config.queue_path)
    checked = [queue] + [Path(str(queue) + suf) for suf in ("-wal", "-shm")
                         if Path(str(queue) + suf).exists()]
    for f in checked:
        mode = stat.S_IMODE(f.stat().st_mode)
        assert mode == 0o600, (f, oct(mode))
    ok(f"berkas antrean izin 0600 ({len(checked)} berkas diperiksa)")
else:
    ok("izin 0600 dilewati di non-POSIX (ACL akun layanan, README)")

# Konflik kunci antrean kunci-sama-isi-beda tercatat log lokal
logs = []
s = make_sender(lambda u, h, r: SendResult(201), logs=logs)
fixed = "00000000-0000-4000-8000-0000000000aa"
s.enqueue(snapshot(idempotency_key=fixed))
s.enqueue(snapshot(idempotency_key=fixed))  # isi sama: diam, sah
assert not any("konflik_kunci_antrean" in line for line in logs)
s.enqueue(snapshot(idempotency_key=fixed, total_equity="999999.00"))
assert any("konflik_kunci_antrean_isi_beda" in line and fixed in line
           for line in logs), logs
assert all("999999" not in line for line in logs)  # tanpa isi keuangan
assert s.pending() == 1  # isi pertama dipertahankan
ok("konflik kunci antrean isi beda tercatat log lokal, isi pertama utuh")

# Produksi tanpa acuan NTP ditolak; dengan acuan jalan; uji boleh tanpa
calls = []
s = make_sender(lambda u, h, r: calls.append(r) or SendResult(201),
                production=True)
s.enqueue(snapshot())
s.flush()  # tanpa reference_unix
assert s.halted == "acuan_jam_wajib" and calls == [] and s.pending() == 1
s2 = make_sender(lambda u, h, r: SendResult(201), production=True)
s2.enqueue(snapshot())
s2.flush(reference_unix=NOW)
assert s2.halted is None and s2.pending() == 0
s3 = make_sender(lambda u, h, r: SendResult(201))  # mode uji
s3.enqueue(snapshot())
s3.flush()
assert s3.halted is None and s3.pending() == 0
ok("produksi tanpa acuan NTP ditolak; dengan acuan/uji jalan")

print(f"\n{passed} uji lulus")
