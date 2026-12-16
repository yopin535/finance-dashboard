// Registry setting terpusat: menambah setting = menambah satu entri di
// sini; halaman Pengaturan dibangkitkan dari daftar ini. Nilai disimpan
// lokal per perangkat (localStorage), tanpa kredensial apa pun.

export type SettingStatus = 'berfungsi' | 'tersimpan' | 'rancangan'
export type SettingType = 'enum' | 'number' | 'account-visibility'
  | 'card-order' | 'fx-manual' | 'ea-risk'

export interface SettingDef {
  id: string
  label: string
  desc: string
  group: string
  type: SettingType
  status: SettingStatus
  defaultValue: unknown
  options?: string[]
  min?: number
  max?: number
  unit?: string
  audit?: boolean // wajib konfirmasi + catatan perubahan
}

export const CARD_SECTIONS: Record<string, string> = {
  ringkasan_rak: 'Ringkasan rak',
  akun: 'Kartu akun',
  kesehatan: 'Kesehatan EA & terminal',
  pending: 'Order pending',
  investasi: 'Investasi (placeholder)',
}

export const SETTINGS_REGISTRY: SettingDef[] = [
  { id: 'base_currency', label: 'Mata uang patokan', group: 'Tampilan & data',
    desc: 'Total rak ditampilkan dalam mata uang ini (bawaan IDR).',
    type: 'enum', options: ['IDR', 'USD'], status: 'berfungsi',
    defaultValue: 'IDR' },
  { id: 'fx_manual_override_usdidr', label: 'Kurs USD→IDR (timpa manual)',
    group: 'Tampilan & data',
    desc: 'Kosong = kurs simulasi dummy bercap waktu. Timpa manual selalu menang, berlabel aktif sejak kapan; peringatan bila aktif > 7 hari. Kurs > 4 hari kalender = basi; kurs hilang = total tidak lengkap.',
    type: 'fx-manual', status: 'berfungsi', defaultValue: null, audit: true },
  { id: 'stale_threshold_minutes', label: 'Ambang basi data akun',
    group: 'Tampilan & data',
    desc: 'Bawaan 15 menit. Akun basi tetap masuk total berlabel ikon+teks, subtotal basi tampil terpisah.',
    type: 'number', min: 1, max: 1440, unit: 'menit',
    status: 'berfungsi', defaultValue: 15 },
  { id: 'account_visibility', label: 'Akun tampil / disembunyikan',
    group: 'Tampilan & data',
    desc: 'Akun tersembunyi dikeluarkan dari total raknya dan berlabel.',
    type: 'account-visibility', status: 'berfungsi',
    defaultValue: { 'live-100': true, 'live-887': true, 'uji-798': true, 'demo-tf-809': true } },
  { id: 'card_order', label: 'Urutan kartu halaman depan',
    group: 'Tampilan & data',
    desc: 'Urutan bagian di halaman ringkasan.',
    type: 'card-order', status: 'berfungsi',
    defaultValue: ['ringkasan_rak', 'akun', 'kesehatan', 'pending', 'investasi'] },
  { id: 'theme', label: 'Tema tampilan', group: 'Tampilan & data',
    desc: 'Arah Fianz gelap atau terang; struktur identik, hanya token warna berganti.',
    type: 'enum', options: ['gelap', 'terang'], status: 'berfungsi',
    defaultValue: 'gelap' },
  { id: 'refresh_interval_seconds', label: 'Interval refresh simulasi',
    group: 'Tampilan & data',
    desc: 'Prototipe tanpa jaringan: refresh pertama menerapkan skenario data segar S1 (angka berubah berlabel), refresh berikutnya hanya memajukan jam simulasi.',
    type: 'number', min: 10, max: 3600, unit: 'detik',
    status: 'berfungsi', defaultValue: 60 },
  { id: 'warning_limits', label: 'Batas peringatan (Rp)',
    group: 'Peringatan & laporan',
    desc: 'Tersimpan lokal, belum memicu peringatan di prototipe.',
    type: 'number', min: 0, max: 100000000000, unit: 'Rp',
    status: 'tersimpan', defaultValue: null },
  { id: 'report_period', label: 'Periode laporan',
    group: 'Peringatan & laporan',
    desc: 'Tersimpan lokal, belum menghasilkan laporan di prototipe.',
    type: 'enum', options: ['daily', 'weekly', 'monthly'],
    status: 'tersimpan', defaultValue: 'daily' },
  { id: 'ea_risk_per_ea_account', label: 'Risk per EA/akun (%)',
    group: 'EA / risk',
    desc: 'Rancangan berlabel: belum tersambung ke EA mana pun, tidak mengeksekusi uang. Perubahan wajib konfirmasi + catatan lokal.',
    type: 'ea-risk', status: 'rancangan', defaultValue: {}, audit: true },
  { id: 'ea_daily_limit', label: 'Batas harian EA (Rp)',
    group: 'EA / risk',
    desc: 'Rancangan berlabel (bawaan contoh dummy Rp500.000 sesuai mockup v3): belum tersambung ke EA mana pun, tidak mengeksekusi uang. Perubahan wajib konfirmasi berlabel rak + catatan lokal.',
    type: 'number', min: 0, max: 100000000000, unit: 'Rp',
    status: 'rancangan', defaultValue: 500000, audit: true },
]

export type SettingValues = Record<string, unknown>

export function defaultValues(): SettingValues {
  const out: SettingValues = {}
  for (const def of SETTINGS_REGISTRY) {
    out[def.id] = def.defaultValue == null ? null
      : JSON.parse(JSON.stringify(def.defaultValue))
  }
  return out
}

export function validateValue(def: SettingDef, value: unknown): string | null {
  if (value == null) return null
  if (def.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return 'Harus berupa angka.'
    }
    if (def.min != null && value < def.min) return `Minimal ${def.min}.`
    if (def.max != null && value > def.max) return `Maksimal ${def.max}.`
  }
  if (def.type === 'enum' && def.options && !def.options.includes(String(value))) {
    return 'Pilihan tidak dikenal.'
  }
  return null
}

export interface ChangeLogEntry {
  at: string; setting_id: string; old_value: unknown; new_value: unknown
  source: string
}

const STORAGE_KEY = 'bakasuki-finance-settings-v1'

export interface StoredState {
  version: number
  values: SettingValues
  changeLog: ChangeLogEntry[]
  targets: unknown[] | null
}

export function loadStored(): StoredState {
  const fallback: StoredState = {
    version: 1, values: defaultValues(), changeLog: [], targets: null,
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<StoredState>
    const values = defaultValues()
    for (const def of SETTINGS_REGISTRY) {
      const v = parsed.values?.[def.id]
      if (v !== undefined && validateValue(def, v) == null) values[def.id] = v
    }
    return {
      version: 1, values,
      changeLog: Array.isArray(parsed.changeLog) ? parsed.changeLog : [],
      targets: Array.isArray(parsed.targets) ? parsed.targets : null,
    }
  } catch {
    return fallback
  }
}

export function saveStored(state: StoredState): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch { /* lokal saja */ }
}
