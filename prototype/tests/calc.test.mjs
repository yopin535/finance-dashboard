// Uji inti hitungan terhadap angka kunci dataset v3 kukiza (beku).
import { readFileSync } from 'node:fs'
import assert from 'node:assert'
import { accountSummary, convert, fxEffective, rakSummary } from '../src/calc.ts'

const ds = JSON.parse(readFileSync(new URL('../src/data/dataset-dummy.json', import.meta.url)))
const snap = ds.metadata.generated_at
const vis = { 'live-100': true, 'live-887': true, 'uji-798': true, 'demo-tf-809': true }
const fx = fxEffective(ds, null)
assert.equal(fx.rate, 16000)

const live = rakSummary(ds, 'live', vis, 'IDR', fx, snap, 15)
assert.equal(live.equity, 31840000, 'Rak Live Rp31.840.000')
assert.equal(live.realizedToday, 224000)
assert.equal(live.floating, -160000)
assert.equal(live.margin, 1920000)
assert.equal(live.freeMargin, 29920000)
assert.equal(live.risk, 2080000)
assert.equal(live.riskUncounted, 1)
assert.equal(live.pendingPlanned, 480000)
assert.equal(live.hasStale, false)

const uji = rakSummary(ds, 'uji_demo', vis, 'IDR', fx, snap, 15)
assert.equal(uji.equity, 239520000, 'Rak Uji/Demo Rp239.520.000')
assert.equal(uji.realizedToday, 320000)
assert.equal(uji.floating, -480000)
assert.equal(uji.risk, 1920000)

// Konversi USC dua langkah: 199.000 USC -> 1.990 USD -> Rp31.840.000
assert.equal(convert(199000, 'USC', 'USD', 16000), 1990)
assert.equal(convert(199000, 'USC', 'IDR', 16000), 31840000)
// Kurs hilang: total tidak lengkap (null), bukan 0
assert.equal(convert(100, 'USD', 'IDR', null), null)
const noFx = rakSummary(ds, 'live', vis, 'IDR',
  { rate: null, mode: 'tidak_tersedia', rateDate: null, activeSince: null, stale: false, manualOld: false, complete: false },
  snap, 15)
assert.equal(noFx.equity, null)
assert.equal(noFx.complete, false)

// Kurs manual menang
const manual = fxEffective(ds, { rate: 16500, active_since: '2026-12-14' })
assert.equal(rakSummary(ds, 'live', vis, 'IDR', manual, snap, 15).equity, 32835000)

// Akun disembunyikan keluar dari total raknya
const hidden = rakSummary(ds, 'uji_demo', { ...vis, 'demo-tf-809': false }, 'IDR', fx, snap, 15)
assert.equal(hidden.equity, 160000000)

// Ambang basi 1 menit: akun basi tetap masuk total + subtotal basi terpisah
const stale = rakSummary(ds, 'live', vis, 'IDR', fx, snap, 1)
assert.equal(stale.equity, 31840000)
assert.equal(stale.hasStale, true)
assert.ok(stale.staleEquity > 0 && stale.staleEquity < stale.equity)

// Per akun: equity, margin bebas, level, terealisasi hari ini (Asia/Tokyo)
const a100 = accountSummary(ds, ds.accounts[0], snap, 15)
assert.equal(a100.equity, 123000); assert.equal(a100.freeMargin, 115000)
assert.equal(a100.realizedToday, 2000); assert.equal(a100.risk, 13000)
assert.ok(Math.abs(a100.marginLevel - 1537.5) < 0.01)
const a887 = accountSummary(ds, ds.accounts[1], snap, 15)
assert.equal(a887.equity, 76000); assert.equal(a887.risk, 0)
assert.equal(a887.riskUncounted, 1)

console.log('SEMUA UJI LULUS: angka kunci v3 cocok (Live Rp31.840.000, Uji/Demo Rp239.520.000)')

// Putaran perbaikan Paint 15 Des 2026 (temuan Itaking + catatan Bidara):
// total hari ini gabungan berlabel, angka dasar tidak berubah.
assert.equal(live.totalToday, 64000, 'Live total hari ini +Rp64.000')
assert.equal(uji.totalToday, -160000, 'Uji/Demo total hari ini −Rp160.000')
assert.equal(rakSummary(ds, 'live', vis, 'USD', fx, snap, 15).equity, 1990)
assert.equal(rakSummary(ds, 'uji_demo', vis, 'USD', fx, snap, 15).equity, 14970)

// Skenario data segar S1: refresh simulasi pertama.
const s1 = JSON.parse(JSON.stringify(ds))
const p1 = s1.positions.find(x => x.position_id === 'pos-live100-1')
p1.current_price = 2606; p1.floating_pl = 6000
s1.metadata.generated_at = '2026-12-14T21:31:00+09:00'
s1.accounts.find(a => a.account_id === 'live-100').last_data_at = s1.metadata.generated_at
const liveS1 = rakSummary(s1, 'live', vis, 'IDR', fx, s1.metadata.generated_at, 15)
assert.equal(liveS1.equity, 32000000, 'S1 Live Rp32.000.000')
assert.equal(liveS1.floating, 0, 'S1 floating Live 0')
assert.equal(liveS1.risk, 2240000, 'S1 risiko Rp2.240.000')
assert.equal(liveS1.riskUncounted, 1)
assert.equal(liveS1.hasStale, false)

// Akun kosong eksplisit (A5): balance 0 tanpa posisi.
const emptyAcc = { ...ds.accounts[0], account_id: 'synthetic-empty', balance: 0, margin: 0 }
const emptySum = accountSummary(ds, emptyAcc, snap, 15)
assert.equal(emptySum.isEmpty, true)
assert.equal(emptySum.equity, 0)
assert.equal(emptySum.marginLevel, null)
assert.equal(a100.isEmpty, false)
console.log('UJI PERBAIKAN LULUS: total hari ini, S1 refresh, akun kosong, patokan USD')
