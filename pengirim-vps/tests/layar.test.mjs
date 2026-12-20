// Uji luring modul layar ringkasan: node --experimental-strip-types tests/layar.test.mjs
// Tanpa jaringan/kunci; baris view dummy.
import assert from 'node:assert/strict'
import {
  createSupabaseSyncSummaryDb,
  formatDecimalId,
  jakartaDate,
  loadRackSummaries,
  mapSyncSummaries,
} from '../layar/syncSummary.ts'

let passed = 0
function ok(name) {
  passed += 1
  console.log(`ok - ${name}`)
}

// 2026-12-19T00:05:00Z = 07:05 Asia/Jakarta tanggal 19.
const NOW = new Date('2026-12-19T00:05:00Z')

function row(over = {}) {
  return {
    rak: 'live',
    schema_version: 1,
    currency: 'USC',
    total_equity: '508000.00',
    pl_today: '2552.00',
    pl_date: '2026-12-19',
    ea_health_status: 'healthy',
    ea_last_heartbeat_at: '2026-12-19T00:04:30Z',
    data_as_of: '2026-12-19T00:04:00Z',
    received_at: '2026-12-19T00:04:02Z',
    expires_at: '2026-12-19T00:19:00Z',
    is_stale: false,
    shelf: 'live',
    ...over,
  }
}

// Kosong berpanduan, bukan nol; dua rak selalu tampil terpisah.
let views = mapSyncSummaries([], NOW)
assert.equal(views.length, 2)
assert.deepEqual(views.map((v) => v.state), ['kosong', 'kosong'])
assert.equal(views[0].equityText, null)
ok('kosong: dua rak kosong berpanduan, bukan angka 0')

// Segar: format desimal string, USC apa adanya, label hari ini.
views = mapSyncSummaries([row()], NOW)
assert.equal(views[0].state, 'segar')
assert.equal(views[0].equityText, '508.000,00 USC')
assert.equal(views[0].plText, '+2.552,00 USC')
assert.equal(views[0].plLabel, 'P/L hari ini (Asia/Jakarta)')
assert.equal(views[0].eaHealthLabel, 'Sehat')
assert.equal(views[1].state, 'kosong')
ok('segar: ekuitas/P-L terformat, USC apa adanya, rak lain tetap kosong')

// Dua rak tidak pernah dijumlah: tidak ada total gabungan.
views = mapSyncSummaries(
  [row(), row({ rak: 'uji_demo', shelf: 'uji', total_equity: '1000.00' })],
  NOW,
)
assert.equal(views[0].equityText, '508.000,00 USC')
assert.equal(views[1].equityText, '1.000,00 USC')
assert.equal(views[1].rackLabel, 'Uji/Demo')
ok('rak Live dan Uji/Demo terpisah, tidak dijumlah')

// Basi dari view maupun dari expires_at klien: tetap tampil berlabel.
views = mapSyncSummaries([row({ is_stale: true })], NOW)
assert.equal(views[0].state, 'basi')
assert.equal(views[0].equityText, '508.000,00 USC')
views = mapSyncSummaries(
  [row({ expires_at: '2026-12-19T00:04:30Z', data_as_of: '2026-12-18T23:49:30Z' })],
  NOW,
)
assert.equal(views[0].stale, true)
assert.equal(views[0].ageText, '15 menit lalu')
ok('basi: nilai terakhir tetap tampil berlabel umur, bukan 0')

// pl_date lewat: label tanggal acuan, bukan "hari ini".
views = mapSyncSummaries([row({ pl_date: '2026-12-18', pl_today: '-100.50' })], NOW)
assert.equal(views[0].plLabel, 'P/L 2026-12-18 (Asia/Jakarta)')
assert.equal(views[0].plText, '-100,50 USC')
assert.equal(jakartaDate(NOW), '2026-12-19')
ok('pl_date lewat berlabel tanggal; tanggal Jakarta benar')

// Kesehatan EA dinilai ulang dari detak saat tampil.
views = mapSyncSummaries(
  [row({ ea_last_heartbeat_at: '2026-12-18T23:50:00Z' })],
  NOW,
)
assert.equal(views[0].eaHealth, 'offline')
assert.equal(views[0].eaHealthLabel, 'Mati')
views = mapSyncSummaries([row({ ea_last_heartbeat_at: null })], NOW)
assert.equal(views[0].eaHealth, 'unknown')
ok('kesehatan EA tidak membeku sehat: detak tua = mati, tanpa detak = tidak diketahui')

// Format desimal tanpa float, termasuk negatif besar.
assert.equal(formatDecimalId('-1234567.89'), '-1.234.567,89')
assert.equal(formatDecimalId('0.00'), '0,00')
ok('format desimal string persis tanpa galat float')

// Adapter: membaca view saja, tanpa filter pemilik; galat generik.
const calls = []
const fakeSupabase = {
  from(table) {
    calls.push(table)
    return {
      async select(columns) {
        calls.push(columns)
        return { data: [row()], error: null }
      },
    }
  },
}
views = await loadRackSummaries(createSupabaseSyncSummaryDb(fakeSupabase), NOW)
assert.equal(calls[0], 'sync_summaries_current')
assert.ok(!calls[1].includes('owner_profile_id'))
assert.equal(views[0].state, 'segar')
const failing = createSupabaseSyncSummaryDb({
  from: () => ({ select: async () => ({ data: null, error: { message: 'x' } }) }),
})
await assert.rejects(() => failing.fetchRows(), /tidak bisa dimuat/)
ok('adapter membaca sync_summaries_current saja; galat tidak jadi angka 0')

console.log(`\n${passed} uji lulus`)
