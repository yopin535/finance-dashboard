// Layar ringkasan tersambung view saat ini — Saori, atas perintah
// Paint #agents 1583595414886551632 (Bidara+Saori sambungkan layar
// ringkasan ke view saat ini + rencana uji dummy).
//
// Sumber baca persis view hidup `sync_summaries_current`
// (security_invoker, grant select authenticated; kolom dari
// migrasi jalur-b final kukiza): id, owner_profile_id, rak,
// schema_version, currency, total_equity, pl_today, pl_date,
// ea_health_status, ea_last_heartbeat_at, data_as_of,
// received_at, expires_at (data_as_of + 15 menit), is_stale,
// shelf. RLS pemilik adalah penegak: klien TIDAK menyaring
// owner_profile_id dan tidak pernah meminta baris profil lain.
//
// Aturan tampilan terkunci:
// - Rak live dan uji_demo terpisah, TIDAK PERNAH dijumlah.
// - Kosong = belum pernah sinkron (kosong berpanduan), bukan 0.
// - Basi (>15 menit) tetap ditampilkan berlabel + umur data,
//   tidak diganti 0 dan tidak disembunyikan.
// - pl_today hanya berlabel "hari ini" bila pl_date sama dengan
//   tanggal Asia/Jakarta saat tampil; selain itu berlabel
//   tanggal acuannya. Definisi: terealisasi Asia/Jakarta +
//   floating (keputusan Paint).
// - Kesehatan EA dinilai ulang dari umur detak saat tampil dan
//   tidak pernah lebih baik dari turunan detak (<=2 menit
//   sehat, >2-10 terganggu, >10 mati, tanpa detak tidak
//   diketahui).
// - Angka diformat dari string desimal apa adanya (tanpa float),
//   currency apa adanya termasuk USC.
//
// Modul ini bagian data Saori; tampilan visualnya Bidara memakai
// RackSummaryView di bawah sebagai kontrak props.

export type Rack = 'live' | 'uji_demo'
export type EaHealth = 'healthy' | 'degraded' | 'offline' | 'unknown'

export interface SyncSummaryRow {
  rak: Rack
  schema_version: number
  currency: string
  total_equity: string
  pl_today: string
  pl_date: string
  ea_health_status: EaHealth
  ea_last_heartbeat_at: string | null
  data_as_of: string
  received_at: string
  expires_at: string
  is_stale: boolean
  shelf: 'live' | 'uji'
}

export interface RackSummaryView {
  rack: Rack
  rackLabel: string
  state: 'kosong' | 'segar' | 'basi'
  /** Kosong berpanduan; null pada state kosong, bukan "0". */
  equityText: string | null
  plText: string | null
  plLabel: string
  eaHealth: EaHealth
  eaHealthLabel: string
  dataAsOf: string | null
  ageText: string | null
  stale: boolean
}

export const SYNC_SUMMARY_COLUMNS =
  'rak,schema_version,currency,total_equity,pl_today,pl_date,' +
  'ea_health_status,ea_last_heartbeat_at,data_as_of,received_at,' +
  'expires_at,is_stale,shelf'

const RACK_LABEL: Record<Rack, string> = {
  live: 'Live',
  uji_demo: 'Uji/Demo',
}

const HEALTH_LABEL: Record<EaHealth, string> = {
  healthy: 'Sehat',
  degraded: 'Terganggu',
  offline: 'Mati',
  unknown: 'Tidak diketahui',
}

const HEALTH_ORDER: Record<EaHealth, number> = {
  healthy: 0,
  degraded: 1,
  offline: 2,
  unknown: 3,
}

/** Format string desimal "-1234567.89" -> "-1.234.567,89" tanpa float. */
export function formatDecimalId(value: string): string {
  const match = /^(-?)(\d+)\.(\d{2})$/.exec(value)
  if (!match) return value
  const [, sign, whole, fraction] = match
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${sign}${grouped},${fraction}`
}

export function formatMoney(value: string, currency: string): string {
  return `${formatDecimalId(value)} ${currency}`
}

export function formatSignedMoney(value: string, currency: string): string {
  const text = formatMoney(value, currency)
  return value.startsWith('-') ? text : `+${text}`
}

/** Tanggal kalender Asia/Jakarta (YYYY-MM-DD) pada saat `now`. */
export function jakartaDate(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function deriveEaHealth(
  reported: EaHealth,
  heartbeatAt: string | null,
  now: Date,
): EaHealth {
  if (!heartbeatAt) return 'unknown'
  const ageMs = now.getTime() - Date.parse(heartbeatAt)
  const derived: EaHealth =
    ageMs <= 2 * 60_000 ? 'healthy' : ageMs <= 10 * 60_000 ? 'degraded' : 'offline'
  if (reported === 'unknown') return derived === 'healthy' ? 'unknown' : derived
  return HEALTH_ORDER[reported] >= HEALTH_ORDER[derived] ? reported : derived
}

export function ageText(dataAsOf: string, now: Date): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - Date.parse(dataAsOf)) / 1000))
  if (seconds < 60) return `${seconds} detik lalu`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} menit lalu`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} jam lalu`
  return `${Math.floor(hours / 24)} hari lalu`
}

function emptyView(rack: Rack): RackSummaryView {
  return {
    rack,
    rackLabel: RACK_LABEL[rack],
    state: 'kosong',
    equityText: null,
    plText: null,
    plLabel: 'P/L hari ini (Asia/Jakarta)',
    eaHealth: 'unknown',
    eaHealthLabel: HEALTH_LABEL.unknown,
    dataAsOf: null,
    ageText: null,
    stale: false,
  }
}

/**
 * Petakan baris view ke tampilan dua rak. Baris rak tak dikenal
 * diabaikan (fail-closed tampilan), duplikat rak: data_as_of
 * terbaru menang. Tidak ada penjumlahan antar rak di mana pun.
 */
export function mapSyncSummaries(
  rows: SyncSummaryRow[],
  now: Date = new Date(),
): RackSummaryView[] {
  const byRack = new Map<Rack, SyncSummaryRow>()
  for (const row of rows) {
    if (row.rak !== 'live' && row.rak !== 'uji_demo') continue
    const existing = byRack.get(row.rak)
    if (!existing || Date.parse(row.data_as_of) > Date.parse(existing.data_as_of)) {
      byRack.set(row.rak, row)
    }
  }
  return (['live', 'uji_demo'] as Rack[]).map((rack) => {
    const row = byRack.get(rack)
    if (!row) return emptyView(rack)
    // is_stale dari view adalah acuan server; cek klien adalah
    // penjaga kedua bila jam tampil melewati expires_at sesudah
    // baris diambil. Salah satu basi = basi.
    const stale = row.is_stale || now.getTime() > Date.parse(row.expires_at)
    const health = deriveEaHealth(row.ea_health_status, row.ea_last_heartbeat_at, now)
    return {
      rack,
      rackLabel: RACK_LABEL[rack],
      state: stale ? 'basi' : 'segar',
      equityText: formatMoney(String(row.total_equity), row.currency),
      plText: formatSignedMoney(String(row.pl_today), row.currency),
      plLabel:
        row.pl_date === jakartaDate(now)
          ? 'P/L hari ini (Asia/Jakarta)'
          : `P/L ${row.pl_date} (Asia/Jakarta)`,
      eaHealth: health,
      eaHealthLabel: HEALTH_LABEL[health],
      dataAsOf: row.data_as_of,
      ageText: ageText(row.data_as_of, now),
      stale,
    }
  })
}

/** Antarmuka sempit klien Supabase (adapter di bawah). */
export interface SyncSummaryDb {
  fetchRows(): Promise<SyncSummaryRow[]>
}

export async function loadRackSummaries(
  db: SyncSummaryDb,
  now: Date = new Date(),
): Promise<RackSummaryView[]> {
  return mapSyncSummaries(await db.fetchRows(), now)
}

/**
 * Adapter Supabase: baca view saja, tanpa filter pemilik
 * (RLS security_invoker yang menyaring), tanpa tulis.
 * Galat diteruskan generik; layar menampilkan keadaan galat,
 * bukan angka nol.
 */
export function createSupabaseSyncSummaryDb(supabase: {
  from: (table: string) => {
    select: (columns: string) => Promise<{
      data: SyncSummaryRow[] | null
      error: { message: string } | null
    }>
  }
}): SyncSummaryDb {
  return {
    async fetchRows() {
      const { data, error } = await supabase
        .from('sync_summaries_current')
        .select(SYNC_SUMMARY_COLUMNS)
      if (error) throw new Error('ringkasan tidak bisa dimuat')
      return data ?? []
    },
  }
}
