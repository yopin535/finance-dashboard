// Prototipe Gelombang 3 — build ulang arah Fianz mengikuti mockup
// Bidara v3 + token spesifikasi. Logika hitung/setting/dataset v3
// beku dipakai ulang dari Gelombang 2 (calc.ts, settings.ts,
// dataset-dummy.json tidak diubah angkanya). Data dummy saja; rak
// Live dan Uji/Demo tidak pernah dicampur/dijumlah; tanpa jaringan,
// kredensial, auth/backend, atau eksekusi uang.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import datasetJson from './data/dataset-dummy.json'
import {
  accountSummary, convert, dateInTokyo, fxEffective, rakSummary,
  type Currency, type Dataset, type Rak,
} from './calc'
import {
  CARD_SECTIONS, SETTINGS_REGISTRY, defaultValues, loadStored,
  saveStored, validateValue,
  type ChangeLogEntry, type SettingDef, type SettingValues,
} from './settings'

const ds = datasetJson as unknown as Dataset
const SNAPSHOT = ds.metadata.generated_at

type View = 'ringkasan' | 'trading' | 'investasi' | 'kas' | 'utang'
  | 'pemasukan' | 'target' | 'laporan' | 'pengaturan' | 'profil' | 'akun'
interface Target {
  target_id: string; scope_rak: string; metric: string
  target_value_idr: number; target_date: string; note: string
}

const fmtNum = (v: number, dec = 0) =>
  v.toLocaleString('id-ID', { minimumFractionDigits: dec, maximumFractionDigits: dec })
const fmtMoney = (v: number | null, cur: Currency, signed = false) => {
  if (v == null) return 'tidak lengkap'
  const sign = signed && v > 0 ? '+' : v < 0 ? '−' : ''
  const abs = Math.abs(v)
  if (cur === 'IDR') return `${sign}Rp${fmtNum(abs)}`
  return `${sign}${fmtNum(abs)} ${cur}`
}
const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit',
    second: '2-digit', hour12: false,
  }).format(new Date(iso)) + ' JST'
const tone = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'pos' : 'neg')
const ageLabel = (minutes: number) =>
  `umur data ${Math.max(0, Math.round(minutes))} menit`

const NUM_WORDS: Record<number, string> = {
  1: 'satu', 2: 'dua', 3: 'tiga', 4: 'empat', 5: 'lima', 6: 'enam',
}
function eaLabel(data: Dataset, accountId: string): string {
  const eas = data.eas.filter(e => e.account_id === accountId)
  if (eas.length === 0) return 'tanpa EA'
  if (eas.length === 1) return eas[0].name
  return `${NUM_WORDS[eas.length] ?? eas.length} EA (${eas.map(e => e.name).join(', ')})`
}

// Rantai audit konversi dengan angka antara (dari Gelombang 2):
// USC ÷100 → USD → IDR; patokan USD berhenti di USD.
function auditChain(
  accounts: ReturnType<typeof rakSummary>['accounts'],
  patokan: Currency, fx: ReturnType<typeof fxEffective>,
): string {
  if (accounts.length === 0) return 'tidak ada akun tampil'
  const parts = accounts.map(a =>
    `${fmtNum(a.equity)} ${a.account.currency} (${a.account.masked_label})`)
  const cur = accounts[0].account.currency
  const totalNative = accounts.reduce((n, a) => n + a.equity, 0)
  let chain = accounts.length > 1
    ? `${parts.join(' + ')} = ${fmtNum(totalNative)} ${cur}`
    : parts[0]
  const usd = convert(totalNative, cur, 'USD', fx.rate)
  if (cur === 'USC') chain += ` ÷ 100 = ${usd == null ? '?' : fmtNum(usd)} USD`
  if (patokan === 'IDR') {
    chain += fx.rate == null
      ? ' × kurs (tidak tersedia — total tidak lengkap)'
      : ` × ${fmtNum(fx.rate)} = ${fmtMoney(convert(totalNative, cur, 'IDR', fx.rate), 'IDR')}`
  } else if (patokan === 'USD' && cur !== 'USC') {
    chain += ` = ${fmtMoney(usd, 'USD')}`
  }
  return chain
}

// Skenario data segar S1 (dari Gelombang 2): refresh simulasi pertama
// menerapkan patch berlabel ini; dataset v3 beku tidak diubah.
function applyFreshScenario(base: Dataset): Dataset {
  const next = JSON.parse(JSON.stringify(base)) as Dataset
  const pos = next.positions.find(x => x.position_id === 'pos-live100-1')
  if (pos) { pos.current_price = 2606; pos.floating_pl = 6000 }
  const t = '2026-12-14T21:31:00+09:00'
  next.metadata.generated_at = t
  const acc = next.accounts.find(a => a.account_id === 'live-100')
  if (acc) acc.last_data_at = t
  const term = next.terminals.find(x => x.terminal_id === 'term-live-100')
  if (term) term.last_data_at = t
  return next
}

// Ikon SVG outline satu keluarga (mockup v3): stroke 1,75px, ujung
// membulat, warna currentColor. Tanpa pustaka ikon eksternal.
const PATHS: Record<string, ReactNode> = {
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.8" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.8" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.8" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.8" /></>,
  trend: <><path d="M3.5 17.5 9 12l3.5 3.5L20 8" /><path d="M14.5 8H20v5.5" /></>,
  gem: <><path d="M7 3.5h10l3.5 5L12 20.5 3.5 8.5Z" /><path d="M3.5 8.5h17M12 20.5 8.5 8.5 12 3.5l3.5 5Z" /></>,
  wallet: <><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10h18" /><circle cx="16.8" cy="14.8" r="1.1" fill="currentColor" stroke="none" /></>,
  swap: <><path d="M4 7.5h13M13.5 4 17 7.5 13.5 11" /><path d="M20 16.5H7M10.5 13 7 16.5l3.5 3.5" /></>,
  plusminus: <><path d="M12 3.5v7M8.5 7h7M8.5 17h7" /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.8" /><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" /></>,
  chart: <><path d="M4 20.5h16.5" /><path d="M7.5 20.5v-6M12 20.5V9.5M16.5 20.5v-9" /></>,
  sliders: <><path d="M4 7h9M17.5 7H20M4 12h3M11.5 12H20M4 17h11M19.5 17H20" /><circle cx="15" cy="7" r="2.2" /><circle cx="9" cy="12" r="2.2" /><circle cx="17" cy="17" r="2.2" /></>,
  user: <><circle cx="12" cy="8" r="3.8" /><path d="M4.5 20.5c1.4-3.4 4.2-5 7.5-5s6.1 1.6 7.5 5" /></>,
  dot: <><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" /></>,
  check: <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />,
  warn: <><path d="M12 4 21 19.5H3Z" /><path d="M12 10v4.2" /><circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none" /></>,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  ban: <><circle cx="12" cy="12" r="8.5" /><path d="M6 6l12 12" /></>,
  pause: <path d="M9 5v14M15 5v14" />,
  up: <path d="M12 5.5 19.5 18h-15Z" />,
  down: <path d="M12 18.5 4.5 6h15Z" />,
  chev: <path d="M6 9.5 12 15.5 18 9.5" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16 20.5 20.5" /></>,
  bell: <><path d="M6 16.5v-5a6 6 0 0 1 12 0v5l1.5 3h-15Z" /><path d="M10 21a2.2 2.2 0 0 0 4 0" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" />,
  refresh: <><path d="M20 12a8 8 0 1 1-2.3-5.6" /><path d="M20 3.5v4h-4" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  empty: <circle cx="12" cy="12" r="8.5" />,
}
function Ic({ n, cls = '' }: { n: string; cls?: string }) {
  return (
    <svg className={`ic-svg ${cls}`} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true">{PATHS[n]}</svg>
  )
}

const MENU: Array<{ group: string; items: Array<{ view: View; label: string; icon: string }> }> = [
  { group: 'UTAMA', items: [
    { view: 'ringkasan', label: 'Ringkasan', icon: 'grid' },
    { view: 'trading', label: 'Trading', icon: 'trend' },
    { view: 'investasi', label: 'Investasi', icon: 'gem' },
  ] },
  { group: 'KEUANGAN', items: [
    { view: 'kas', label: 'Kas & Bank', icon: 'wallet' },
    { view: 'utang', label: 'Utang & Piutang', icon: 'swap' },
    { view: 'pemasukan', label: 'Pemasukan & Pengeluaran', icon: 'plusminus' },
  ] },
  { group: 'LAINNYA', items: [
    { view: 'target', label: 'Target', icon: 'target' },
    { view: 'laporan', label: 'Laporan', icon: 'chart' },
    { view: 'pengaturan', label: 'Pengaturan', icon: 'sliders' },
    { view: 'profil', label: 'Profil', icon: 'user' },
  ] },
]
const VIEW_LABEL: Record<string, string> = {
  ringkasan: 'Ringkasan', trading: 'Trading', investasi: 'Investasi',
  kas: 'Kas & Bank', utang: 'Utang & Piutang',
  pemasukan: 'Pemasukan & Pengeluaran', target: 'Target',
  laporan: 'Laporan', pengaturan: 'Pengaturan', profil: 'Profil',
  akun: 'Detail akun',
}

// Status EA turunan dataset: Error/Terputus/Jeda (Algo mati)/
// Peringatan (posisi tanpa SL milik EA ini)/Berjalan. Ikon + teks.
type EaStatus = { code: string; label: string; icon: string; cls: string }
function eaStatus(data: Dataset, ea: Dataset['eas'][number]): EaStatus {
  const term = data.terminals.find(t => t.terminal_id === ea.terminal_id)
  if (ea.last_error) return { code: 'error', label: 'Error', icon: 'x', cls: 'err' }
  if (term && !term.connected) {
    return { code: 'terputus', label: 'Terputus — status EA tidak diketahui', icon: 'ban', cls: 'err' }
  }
  if (term && !term.algo_trading) {
    return { code: 'jeda', label: 'Jeda — Algo Trading mati', icon: 'pause', cls: 'pause' }
  }
  const noSl = data.positions.some(p =>
    p.account_id === ea.account_id && p.magic === ea.magic && p.sl == null)
  if (noSl) return { code: 'peringatan', label: 'Peringatan — posisi tanpa SL', icon: 'warn', cls: 'warn' }
  return { code: 'berjalan', label: 'Berjalan', icon: 'dot', cls: 'run' }
}
function StChip({ st }: { st: EaStatus }) {
  return <span className={`st ${st.cls}`}><Ic n={st.icon} cls="ic-sm" /> {st.label}</span>
}

// P/L hari ini per EA (terealisasi deal magic ini + floating posisi
// magic ini), dalam mata uang akunnya; shadow tanpa akun = null.
function eaToday(data: Dataset, ea: Dataset['eas'][number]): number | null {
  if (!ea.account_id) return null
  const realized = data.closed_deals
    .filter(d => d.account_id === ea.account_id && d.magic === ea.magic
      && dateInTokyo(d.closed_at) === data.metadata.business_date)
    .reduce((s, d) => s + d.realized_pl_net, 0)
  const floating = data.positions
    .filter(p => p.account_id === ea.account_id && p.magic === ea.magic)
    .reduce((s, p) => s + p.floating_pl, 0)
  return realized + floating
}

export default function App() {
  const [stored] = useState(loadStored)
  const [values, setValues] = useState<SettingValues>(stored.values)
  const [changeLog, setChangeLog] = useState<ChangeLogEntry[]>(stored.changeLog)
  const [targets, setTargets] = useState<Target[]>(
    (stored.targets as Target[] | null) ?? ds.targets_notes)
  const [rak, setRak] = useState<Rak>('live')
  const [view, setView] = useState<View>('ringkasan')
  const [selectedAccount, setSelectedAccount] = useState<string | null>(null)
  const [clock, setClock] = useState(SNAPSHOT)
  const [lastRefresh, setLastRefresh] = useState(SNAPSHOT)
  const [simStep, setSimStep] = useState(0)
  const [drawer, setDrawer] = useState(false)
  const [query, setQuery] = useState('')
  const [pending, setPending] = useState<
    { def: SettingDef; value: unknown } | null>(null)
  const data = useMemo(
    () => (simStep === 0 ? ds : applyFreshScenario(ds)), [simStep])

  useEffect(() => {
    saveStored({ version: 1, values, changeLog, targets })
  }, [values, changeLog, targets])

  const refreshSec = Number(values.refresh_interval_seconds ?? 60)
  const doRefresh = () => {
    setSimStep(1)
    setClock(prev => new Date(Date.parse(prev) + refreshSec * 1000).toISOString())
    setLastRefresh(prev => new Date(Date.parse(prev) + refreshSec * 1000).toISOString())
  }
  useEffect(() => {
    const t = setInterval(doRefresh, Math.min(refreshSec, 60) * 1000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSec])

  const patokan = (values.base_currency as Currency) ?? 'IDR'
  const visibility = (values.account_visibility as Record<string, boolean>) ?? {}
  const staleMin = Number(values.stale_threshold_minutes ?? 15)
  const manual = values.fx_manual_override_usdidr as
    { rate: number; active_since: string } | null
  const fx = useMemo(() => fxEffective(data, manual), [data, manual])
  const summary = useMemo(
    () => rakSummary(data, rak, visibility, patokan, fx, clock, staleMin),
    [data, rak, visibility, patokan, fx, clock, staleMin])
  const liveSummary = useMemo(
    () => rakSummary(data, 'live', visibility, patokan, fx, clock, staleMin),
    [data, visibility, patokan, fx, clock, staleMin])
  const ujiSummary = useMemo(
    () => rakSummary(data, 'uji_demo', visibility, patokan, fx, clock, staleMin),
    [data, visibility, patokan, fx, clock, staleMin])
  const dailyLimit = values.ea_daily_limit == null
    ? null : Number(values.ea_daily_limit)

  const applySetting = (def: SettingDef, value: unknown, source = 'pengguna') => {
    setValues(prev => ({ ...prev, [def.id]: value }))
    setChangeLog(prev => [{
      at: new Date().toISOString(), setting_id: def.id,
      old_value: values[def.id] ?? null, new_value: value, source,
    }, ...prev].slice(0, 100))
  }
  // Setting audit/EA-risk: konfirmasi berlabel rak (modal) + catatan
  // perubahan lokal. Mengembalikan true bila diterima/dijadwalkan.
  const setSetting = (def: SettingDef, value: unknown) => {
    const err = validateValue(def, value)
    if (err) { alert(`${def.label}: ${err}`); return false }
    if (def.audit) { setPending({ def, value }); return true }
    applySetting(def, value)
    return true
  }
  const resetAll = () => {
    if (!window.confirm('Reset semua setting ke bawaan aman?')) return
    setValues(defaultValues())
    setChangeLog(prev => [{
      at: new Date().toISOString(), setting_id: '(semua)',
      old_value: null, new_value: 'bawaan', source: 'reset',
    }, ...prev])
  }

  const theme = String(values.theme ?? 'gelap') === 'terang' ? 'terang' : 'gelap'
  const hiddenCount = data.accounts.filter(
    a => a.rak === rak && visibility[a.account_id] === false).length
  const rakAccounts = data.accounts.filter(a => a.rak === rak)
  const rakTerminals = data.terminals.filter(t =>
    t.account_id != null
      ? rakAccounts.some(a => a.account_id === t.account_id)
      : rak === 'uji_demo')
  const algoOff = rakTerminals.filter(t => !t.algo_trading)
  const disconnected = rakTerminals.filter(t => !t.connected)
  const noSlCount = data.positions.filter(p =>
    rakAccounts.some(a => a.account_id === p.account_id) && p.sl == null).length
  const positionCount = data.positions.filter(p =>
    rakAccounts.some(a => a.account_id === p.account_id)).length
  const eaWarnCount = data.eas.filter(e =>
    (rakAccounts.some(a => a.account_id === e.account_id)
      || (rak === 'uji_demo' && e.account_id == null))
    && eaStatus(data, e).code !== 'berjalan').length
  const floatingIdr = summary.floating == null ? null
    : convert(summary.floating, patokan, 'IDR', fx.rate)
  const liveEquityIdr = useMemo(
    () => rakSummary(data, 'live', visibility, 'IDR', fx, clock, staleMin).equity,
    [data, visibility, fx, clock, staleMin])
  const marginLevel = summary.margin != null && summary.margin > 0
    && summary.equity != null ? summary.equity / summary.margin * 100 : null
  // Drawdown terburuk (definisi dummy berlabel): floating akun paling
  // negatif dibagi balance akun itu.
  const worstDd = summary.accounts.length === 0 ? null
    : Math.min(...summary.accounts.map(a =>
      a.account.balance > 0 ? a.floating / a.account.balance * 100 : 0))

  const go = (v: View) => { setView(v); setDrawer(false) }
  const switchRak = (r: Rak) => { setRak(r); setView('ringkasan'); setDrawer(false) }
  const badge = (v: View): string | null => {
    if (v === 'trading') return `${positionCount} posisi`
    if (['investasi', 'kas', 'utang', 'pemasukan', 'laporan'].includes(v)) return 'segera'
    return null
  }
  const sidebar = (
    <>
      <div className="logo">Fianz<small>Platform Keuangan · dummy</small></div>
      {MENU.map(g => (
        <div key={g.group}>
          <div className="grp">{g.group}</div>
          {g.items.map(item => (
            <button key={item.view}
              className={`mi ${view === item.view ? 'on' : ''}`}
              onClick={() => go(item.view)}>
              <Ic n={item.icon} /> {item.label}
              {badge(item.view) && <span className="bdg">{badge(item.view)}</span>}
            </button>
          ))}
        </div>
      ))}
      <div className="sidefoot">
        <div className="kick">Mode rak aktif</div>
        <div className="rakseg" role="tablist" aria-label="Pemilih rak">
          <button className={rak === 'live' ? 'on' : ''}
            onClick={() => switchRak('live')}>
            {rak === 'live' && <Ic n="dot" cls="ic-sm" />} LIVE</button>
          <button className={rak === 'uji_demo' ? 'on' : ''}
            onClick={() => switchRak('uji_demo')}>UJI/DEMO</button>
        </div>
        <div>{disconnected.length === 0
          ? <><Ic n="check" cls="ic-sm" /> Koneksi terminal terhubung</>
          : <span className="neg"><Ic n="ban" cls="ic-sm" /> {disconnected.length} terminal terputus</span>}</div>
        {noSlCount > 0 && (
          <div className="warn-text"><Ic n="warn" cls="ic-sm" /> {noSlCount} posisi tanpa SL</div>)}
        {summary.hasStale && (
          <div className="warn-text"><Ic n="warn" cls="ic-sm" /> Data basi — lihat ringkasan</div>)}
        <div className="mut"><Ic n="clock" cls="ic-sm" /> Data terakhir {fmtTime(data.metadata.generated_at)}</div>
      </div>
    </>
  )

  return (
    <div className={`app theme-${theme} rak-${rak}`}>
      <aside className="side">{sidebar}</aside>
      {drawer && (
        <div className="drawer" onClick={() => setDrawer(false)}>
          <div className="drawer-panel" onClick={e => e.stopPropagation()}>{sidebar}</div>
        </div>
      )}
      <div className="main">
        <div className="stickybar" aria-label="Angka penting rak aktif">
          <span>P/L melayang<b className={tone(summary.floating)}>
            {floatingIdr == null ? '—'
              : `${floatingIdr > 0 ? '+' : floatingIdr < 0 ? '−' : ''}Rp${fmtNum(Math.abs(Math.round(floatingIdr / 1000)))} rb`}</b></span>
          <span>Level margin<b>{marginLevel == null ? '—' : `${fmtNum(Math.round(marginLevel))}%`}</b></span>
          <span>DD terburuk<b className={worstDd != null && worstDd < 0 ? 'neg' : ''}>
            {worstDd == null ? '—' : `${fmtNum(worstDd, 1).replace('-', '−')}%`}</b></span>
          <span>EA<b className={eaWarnCount > 0 ? 'warn-text' : ''}>
            {eaWarnCount > 0
              ? <><Ic n="warn" cls="ic-sm" /> {eaWarnCount} peringatan</>
              : <><Ic n="check" cls="ic-sm" /> normal</>}</b></span>
        </div>

        <header className="top">
          <button className="iconbtn menu-btn" aria-label="Menu lengkap"
            onClick={() => setDrawer(true)}><Ic n="menu" /></button>
          <h1>{VIEW_LABEL[view]}</h1>
          <span className={`chip ${rak === 'live' ? 'ok' : 'warn'}`}>
            <Ic n="dot" cls="ic-sm" />
            {rak === 'live' ? 'RAK LIVE — uang asli' : 'RAK UJI/DEMO — bukan uang asli'}
          </span>
          <span className={`chip ${summary.hasStale ? 'warn' : ''}`}>
            {summary.hasStale && <Ic n="warn" cls="ic-sm" />}
            Data terakhir {fmtTime(data.metadata.generated_at)}
            {summary.hasStale ? ' · mengandung data basi' : ''}
          </span>
          <span className={`chip ${algoOff.length > 0 ? 'bad' : 'ok'}`}>
            <Ic n={algoOff.length > 0 ? 'x' : 'check'} cls="ic-sm" />
            Algo Trading: {algoOff.length > 0 ? 'MATI di sebagian terminal' : 'AKTIF'}
          </span>
          <label className="search">
            <Ic n="search" cls="ic-sm" />
            <input aria-label="Cari simbol, akun, atau EA" placeholder="Cari posisi…"
              value={query}
              onChange={e => { setQuery(e.target.value); if (view !== 'trading') setView('trading') }} />
          </label>
          <button className="iconbtn" aria-label="Peringatan"
            onClick={() => go('ringkasan')}><Ic n="bell" /></button>
          <button className="iconbtn"
            aria-label={theme === 'gelap' ? 'Mode terang' : 'Mode gelap'}
            onClick={() => {
              const def = SETTINGS_REGISTRY.find(d => d.id === 'theme')!
              setSetting(def, theme === 'gelap' ? 'terang' : 'gelap')
            }}>
            <Ic n={theme === 'gelap' ? 'sun' : 'moon'} /></button>
          <button className="iconbtn" aria-label="Profil" onClick={() => go('profil')}>
            <Ic n="user" /></button>
          <button className="btn ghost" onClick={doRefresh}>
            <Ic n="refresh" cls="ic-sm" /> Refresh simulasi</button>
          <span className="chip off">dummy · refresh {fmtTime(lastRefresh)}
            {simStep === 1 ? ' · skenario S1 diterapkan' : ' · snapshot dasar'}</span>
        </header>

        {rak === 'uji_demo' && (view === 'ringkasan' || view === 'trading') && (
          <div className="demo-band"><Ic n="warn" cls="ic-sm" /> RAK UJI/DEMO —
            BUKAN UANG ASLI · TIDAK MASUK TOTAL LIVE</div>
        )}

        {view === 'ringkasan' && (
          <Ringkasan data={data} rak={rak} summary={summary}
            liveSummary={liveSummary} ujiSummary={ujiSummary}
            fx={fx} patokan={patokan} hiddenCount={hiddenCount}
            dailyLimit={dailyLimit}
            cardOrder={(values.card_order as string[]) ?? []}
            onOpenAccount={id => { setSelectedAccount(id); setView('akun') }}
            onGoTrading={() => go('trading')} />
        )}
        {view === 'trading' && (
          <Trading data={data} rak={rak} summary={summary} fx={fx}
            patokan={patokan} query={query} dailyLimit={dailyLimit}
            onOpenAccount={id => { setSelectedAccount(id); setView('akun') }} />
        )}
        {view === 'akun' && selectedAccount && (
          <DetailAkun data={data} accountId={selectedAccount} fx={fx}
            patokan={patokan} clock={clock} staleMin={staleMin}
            onBack={() => setView('trading')} />
        )}
        {view === 'target' && (
          <TargetCatatan targets={targets} setTargets={setTargets}
            liveEquityIdr={liveEquityIdr} />
        )}
        {view === 'pengaturan' && (
          <Pengaturan values={values} setSetting={setSetting}
            resetAll={resetAll} changeLog={changeLog} fx={fx} />
        )}
        {['investasi', 'kas', 'utang', 'pemasukan', 'laporan', 'profil']
          .includes(view) && (
          <Placeholder view={view} rak={rak} />
        )}

        <footer className="foot">
          Prototipe Gelombang 3 (arah Fianz, mockup Bidara v3) · dataset
          dummy v3 kukiza ({data.metadata.dataset_id}) · snapshot
          {' '}{fmtTime(data.metadata.generated_at)}
          {simStep === 1 ? ' (skenario data segar S1)' : ''} · tanpa data
          asli, kredensial, kunci API, panggilan jaringan keuangan,
          auth/backend, atau eksekusi uang. Rak Live dan Uji/Demo tidak
          pernah dijumlah.
        </footer>
      </div>

      <nav className="bottomnav" aria-label="Navigasi bawah">
        {([['ringkasan', 'Ringkasan', 'grid'], ['trading', 'Trading', 'trend'],
          ['investasi', 'Investasi', 'gem'], ['kas', 'Kas', 'wallet'],
          ['pengaturan', 'Atur', 'sliders']] as Array<[View, string, string]>)
          .map(([v, label, icon]) => (
            <button key={v} className={view === v ? 'on' : ''}
              onClick={() => go(v)}><Ic n={icon} />{label}</button>
          ))}
      </nav>

      {pending && (
        <div className="modal-back" role="dialog" aria-modal="true">
          <div className="modal">
            <span className={`raktag ${rak === 'live' ? 'live' : 'demo'}`}>
              <Ic n="dot" cls="ic-sm" /> KONFIRMASI · {rak === 'live'
                ? 'RAK LIVE' : 'RAK UJI/DEMO — BUKAN UANG ASLI'}</span>
            <p style={{ margin: '12px 0 4px' }}>
              <b>Ubah “{pending.def.label}”?</b></p>
            <p className="mut" style={{ margin: 0 }}>
              {pending.def.status === 'rancangan'
                ? 'Ini rancangan berlabel, belum tersambung ke EA mana pun dan tidak mengeksekusi uang. '
                : ''}
              Nilai baru: {JSON.stringify(pending.value)}. Perubahan
              dicatat di catatan perubahan lokal per perangkat.</p>
            <p className="row" style={{ marginTop: 16 }}>
              <button className="btn primary"
                onClick={() => setPending(null)}>Batal</button>
              <button className="btn outline" onClick={() => {
                applySetting(pending.def, pending.value)
                setPending(null)
              }}>Lanjut{pending.def.status === 'rancangan' ? ' (rancangan)' : ''}</button>
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

type RakSum = ReturnType<typeof rakSummary>
type Fx = ReturnType<typeof fxEffective>

function RakCard(props: {
  sum: RakSum; fx: Fx; patokan: Currency; active: boolean
}) {
  const s = props.sum
  const live = s.rak === 'live'
  return (
    <div className={`card ${live ? 'livecard' : 'democard'}`}>
      <span className={`raktag ${live ? 'live' : 'demo'}`}>
        {live && <Ic n="dot" cls="ic-sm" />}
        {live ? 'RAK LIVE · UANG ASLI' : 'RAK UJI/DEMO · BUKAN UANG ASLI'}
        {props.active ? ' · RAK AKTIF' : ''}
      </span>
      <div className="kick" style={{ marginTop: 10 }}>
        Total ekuitas {live ? 'Live' : 'Uji/Demo'} · patokan {props.patokan}</div>
      <div className="big" style={live ? undefined : { color: 'var(--mut)' }}>
        {fmtMoney(s.equity, props.patokan)}</div>
      <div className="audit">{auditChain(s.accounts, props.patokan, props.fx)}
        {!live && ' · dilaporkan terpisah, tidak masuk total Live'}</div>
      <p className="row" style={{ margin: '10px 0 0' }}>
        <span className="chip">
          <Ic n={s.realizedToday != null && s.realizedToday < 0 ? 'down' : 'up'} cls="ic-sm" />
          <span className={tone(s.realizedToday)}>
            {fmtMoney(s.realizedToday, props.patokan, true)}</span>
          {' '}terealisasi · hari ini (Asia/Tokyo)</span>
        <span className="chip">
          <Ic n={s.floating != null && s.floating < 0 ? 'down' : 'up'} cls="ic-sm" />
          <span className={tone(s.floating)}>
            {fmtMoney(s.floating, props.patokan, true)}</span>
          {' '}melayang · saat ini</span>
      </p>
      <p className="audit">Total hari ini (gabungan berlabel terealisasi +
        melayang): <b className={tone(s.totalToday)}>
          {fmtMoney(s.totalToday, props.patokan, true)}</b></p>
    </div>
  )
}

// Grafik P/L melayang akurat: sumbu berlabel, garis nol tegas, negatif
// di bawah nol, kontrol rentang, tooltip presisi (hover/sentuh titik).
// Deret intraday dummy berlabel; titik terakhir = floating rak aktif
// dari dataset, bukan data historis asli.
function PlChart({ rak, floatingIdr }: { rak: Rak; floatingIdr: number | null }) {
  const [range, setRange] = useState<'hari' | '7' | '30'>('hari')
  const [tip, setTip] = useState<string | null>(null)
  const end = floatingIdr ?? 0
  const scale = Math.max(Math.abs(end), 160000)
  const shapes: Record<string, { labels: string[]; frac: number[] }> = {
    hari: {
      labels: ['09:00', '10:30', '11:00', '12:30', '13:00', '14:30', '15:00', '18:00', '21:30'],
      frac: [0, -0.5, -0.25, 0.375, 0.75, 0.25, -0.25, -0.75, 1],
    },
    '7': {
      labels: ['8 Des', '9 Des', '10 Des', '11 Des', '12 Des', '13 Des', '14 Des'],
      frac: [0.4, -0.3, 0.8, 0.2, -0.6, 0.5, 1],
    },
    '30': {
      labels: ['15 Nov', '22 Nov', '29 Nov', '6 Des', '14 Des'],
      frac: [-0.5, 0.6, 0.1, 0.9, 1],
    },
  }
  const shape = shapes[range]
  // Titik terakhir dikunci ke floating dataset; titik lain deret dummy
  // diskalakan terhadapnya (tanda mengikuti bentuk mockup).
  const pts = shape.frac.map((f, i) =>
    i === shape.frac.length - 1 ? end : f * scale)
  const maxAbs = Math.max(...pts.map(Math.abs), 1)
  const W = 640, H = 230, L = 76, R = 624, T = 20, B = 196
  const y = (v: number) => (T + B) / 2 - v / maxAbs * ((B - T) / 2 - 6)
  const x = (i: number) => L + 20 + i * (R - L - 40) / (pts.length - 1)
  const ticks = [maxAbs, maxAbs / 2, 0, -maxAbs / 2, -maxAbs]
  const fmtTick = (v: number) => v === 0 ? '0'
    : `${v > 0 ? '+' : '−'}${fmtNum(Math.round(Math.abs(v) / 1000))} rb`
  return (
    <div className="card">
      <div className="row">
        <b>P/L melayang {rak === 'live' ? 'Rak Live' : 'Rak Uji/Demo'}</b>
        <span className="mut">deret dummy · IDR · titik terakhir = dataset</span>
        <span className="pills" style={{ margin: '0 0 0 auto' }}>
          {([['hari', 'Hari ini'], ['7', '7 hari'], ['30', '30 hari']] as const)
            .map(([r, label]) => (
              <button key={r} className={`pill ${range === r ? 'on' : ''}`}
                onClick={() => { setRange(r); setTip(null) }}>{label}</button>
            ))}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img"
        aria-label="Grafik P/L melayang dengan sumbu dan garis nol">
        <line x1={L} y1={T} x2={L} y2={B} stroke="#8C8C8C" />
        {ticks.map((t, i) => (
          <g key={i}>
            <text x={L - 6} y={y(t) + 4} fontSize="12" fill="#8C8C8C"
              textAnchor="end">{fmtTick(t)}</text>
            <line x1={L} y1={y(t)} x2={R} y2={y(t)}
              stroke={t === 0 ? 'currentColor' : 'var(--line)'}
              strokeWidth={t === 0 ? 1.6 : 1} />
          </g>
        ))}
        <polyline fill="none" stroke="#7B4BFF" strokeWidth="2.6"
          points={pts.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
        {pts.map((v, i) => (
          <circle key={i} cx={x(i)} cy={y(v)} r={i === pts.length - 1 ? 4.5 : 3.5}
            fill={v < 0 ? '#DC3D32' : '#7B4BFF'} style={{ cursor: 'pointer' }}
            onMouseEnter={() => setTip(
              `${shape.labels[i]}${range === 'hari' ? ' JST' : ''} · ${fmtMoney(v, 'IDR', true)}`)}
            onClick={() => setTip(
              `${shape.labels[i]}${range === 'hari' ? ' JST' : ''} · ${fmtMoney(v, 'IDR', true)}`)}>
            <title>{shape.labels[i]} · {fmtMoney(v, 'IDR', true)}</title>
          </circle>
        ))}
        {shape.labels.map((label, i) => (
          (i % Math.ceil(shape.labels.length / 5) === 0 || i === shape.labels.length - 1) && (
            <text key={i} x={x(i)} y={216} fontSize="12" fill="#8C8C8C"
              textAnchor="middle">{label}</text>
          )
        ))}
      </svg>
      <div className="mut chart-tip">
        Sumbu + garis nol wajib; nilai negatif di bawah nol. Tooltip
        presisi saat disentuh: <b>{tip ?? `21:30 JST · ${fmtMoney(end, 'IDR', true)}`}</b>.
        Bukan grafik dekoratif; deret selain titik terakhir adalah dummy.</div>
    </div>
  )
}

function EaTiles(props: {
  data: Dataset; rak: Rak; fx: Fx; patokan: Currency
  dailyLimit: number | null
}) {
  const { data, rak } = props
  const accountIds = new Set(
    data.accounts.filter(a => a.rak === rak).map(a => a.account_id))
  const eas = data.eas.filter(e =>
    e.account_id != null ? accountIds.has(e.account_id) : rak === 'uji_demo')
  return (
    <div className="card">
      <b>Kesehatan EA — {rak === 'live' ? 'Rak Live' : 'Rak Uji/Demo'}</b>
      {' '}<span className="mut">pola ubin seragam</span>
      <div className="tiles" style={{ marginTop: 12 }}>
        {eas.map(ea => {
          const acc = data.accounts.find(a => a.account_id === ea.account_id)
          const st = eaStatus(data, ea)
          const todayNative = eaToday(data, ea)
          const today = acc && todayNative != null
            ? convert(todayNative, acc.currency, props.patokan, props.fx.rate)
            : null
          const dd = acc && acc.balance > 0 && todayNative != null
            ? Math.min(0, data.positions
              .filter(p => p.account_id === acc.account_id && p.magic === ea.magic)
              .reduce((s, p) => s + p.floating_pl, 0) / acc.balance * 100)
            : null
          const limit = props.dailyLimit
          const todayIdr = acc && todayNative != null
            ? convert(todayNative, acc.currency, 'IDR', props.fx.rate) : null
          const used = todayIdr != null && limit != null && limit > 0
            ? Math.max(0, -todayIdr) / limit * 100 : null
          return (
            <div key={ea.ea_id} className="tile">
              <h4>{ea.name} <StChip st={st} /></h4>
              <div className="mut">{acc
                ? `${acc.masked_label} · ${acc.currency}`
                : 'shadow · tanpa akun uang'} · detak {fmtTime(ea.last_heartbeat_at)}</div>
              {today != null ? (
                <>
                  <div className={`num ${tone(today)}`}>
                    {fmtMoney(today, props.patokan, true)}</div>
                  <div className="mut">P/L hari ini (terealisasi + melayang,
                    berlabel gabungan) · DD melayang {dd == null ? '—'
                      : `${fmtNum(dd, 1).replace('-', '−')}%`}</div>
                </>
              ) : (
                <div className="mut">Tanpa akun uang — tidak masuk total
                  rak mana pun (nilai kosong eksplisit, bukan nol).</div>
              )}
              {used != null && (
                <>
                  <div className="bar"><i
                    className={used >= 100 ? 'badb' : used >= 50 ? 'warnb' : ''}
                    style={{ width: `${Math.min(100, used)}%` }} /></div>
                  <div className="mut">{fmtNum(Math.round(used))}% ke batas
                    rugi harian rancangan {fmtMoney(limit, 'IDR')}
                    {used >= 100 ? ' — melewati batas rancangan' : ''}</div>
                </>
              )}
            </div>
          )
        })}
      </div>
      <p className="mut" style={{ margin: '12px 0 0' }}>
        Chip status lengkap: <span className="st run"><Ic n="dot" cls="ic-sm" /> Berjalan</span>{' '}
        <span className="st pause"><Ic n="pause" cls="ic-sm" /> Jeda</span>{' '}
        <span className="st warn"><Ic n="warn" cls="ic-sm" /> Peringatan</span>{' '}
        <span className="st err"><Ic n="x" cls="ic-sm" /> Error</span>{' '}
        <span className="st err"><Ic n="ban" cls="ic-sm" /> Terputus</span>
        {' '}— ikon + teks, tidak warna saja. EA rak lain tampil hanya
        saat rak itu aktif.</p>
    </div>
  )
}

function Ringkasan(props: {
  data: Dataset; rak: Rak; summary: RakSum
  liveSummary: RakSum; ujiSummary: RakSum
  fx: Fx; patokan: Currency; hiddenCount: number
  dailyLimit: number | null; cardOrder: string[]
  onOpenAccount: (id: string) => void; onGoTrading: () => void
}) {
  const { data, summary: s, fx, patokan } = props
  const rakLabel = s.rak === 'live' ? 'Rak Live' : 'Rak Uji/Demo'
  const balance = s.accounts.reduce<number | null>((total, a) => {
    if (total == null) return null
    const v = convert(a.account.balance, a.account.currency, patokan, fx.rate)
    return v == null ? null : total + v
  }, 0)
  const marginLevel = s.margin != null && s.margin > 0 && s.equity != null
    ? s.equity / s.margin * 100 : null
  const marginUse = s.margin != null && s.equity != null && s.equity > 0
    ? s.margin / s.equity * 100 : null
  const limit = props.dailyLimit
  const floatingIdr = s.floating == null ? null
    : convert(s.floating, patokan, 'IDR', fx.rate)
  const limitUsed = floatingIdr != null && limit != null && limit > 0
    ? Math.max(0, -floatingIdr) / limit * 100 : null
  const recentPositions = data.positions
    .filter(p => s.accounts.some(a => a.account.account_id === p.account_id))
    .slice(0, 4)
  const lastDeal = data.closed_deals
    .filter(d => s.accounts.some(a => a.account.account_id === d.account_id))
    .sort((a, b) => b.closed_at.localeCompare(a.closed_at))[0]

  const sections: Record<string, ReactNode> = {
    ringkasan_rak: (
      <div key="ringkasan_rak" className="colstack">
        <div className="pair">
          <RakCard sum={props.liveSummary} fx={fx} patokan={patokan}
            active={props.rak === 'live'} />
          <RakCard sum={props.ujiSummary} fx={fx} patokan={patokan}
            active={props.rak === 'uji_demo'} />
        </div>
        {(!fx.complete || fx.stale || fx.manualOld || s.hasStale
          || props.hiddenCount > 0) && (
          <div className="card">
            <b><Ic n="warn" cls="ic-sm" /> Peringatan data &amp; kurs</b>
            {!fx.complete && (
              <p className="alert bad"><Ic n="x" cls="ic-sm" /> Total tidak
                lengkap — kurs tidak tersedia (bukan Rp0). Isi timpa
                manual di Pengaturan.</p>)}
            {fx.stale && fx.complete && (
              <p className="alert"><Ic n="warn" cls="ic-sm" /> Kurs basi ·
                tanggal kurs {fx.rateDate} (lebih dari 4 hari kalender).</p>)}
            {fx.manualOld && (
              <p className="alert"><Ic n="warn" cls="ic-sm" /> Timpa manual
                aktif sejak {fx.activeSince?.slice(0, 10)} (lebih dari 7 hari).</p>)}
            {s.hasStale && (
              <p className="alert"><Ic n="warn" cls="ic-sm" /> Data basi —
                total mengandung data basi; subtotal basi
                {' '}{fmtMoney(s.staleEquity, patokan)} tampil terpisah.
                Akun basi tetap masuk total berlabel ikon+teks.</p>)}
            {props.hiddenCount > 0 && (
              <p className="mut">{props.hiddenCount} akun rak ini
                disembunyikan lewat Pengaturan dan tidak masuk total.</p>)}
            <p className="mut" style={{ margin: '8px 0 0' }}>
              Kurs efektif: {fx.rate == null ? 'tidak tersedia'
                : `1 USD = Rp${fmtNum(fx.rate)} (${fx.mode === 'manual'
                  ? `timpa manual menang, aktif sejak ${fx.activeSince?.slice(0, 10)}`
                  : fx.mode === 'cached'
                    ? `cache basi, tanggal kurs ${fx.rateDate}`
                    : `simulasi dummy bercap waktu, tanggal kurs ${fx.rateDate}`})`}
              {' · '}waktu data terakhir {fmtTime(data.metadata.generated_at)}.</p>
          </div>
        )}
        <PlChart rak={props.rak} floatingIdr={
          patokan === 'IDR' ? s.floating
            : convert(s.floating ?? 0, patokan, 'IDR', fx.rate)} />
      </div>
    ),
    akun: (
      <div key="akun" className="card">
        <h2>Akun {rakLabel}</h2>
        <div className="tiles">
          {s.accounts.map(a => (
            <button key={a.account.account_id} className="tile account-card"
              onClick={() => props.onOpenAccount(a.account.account_id)}>
              <h4>{a.account.display_name} — {eaLabel(data, a.account.account_id)}
                {' · '}{a.account.currency}
                {a.isEmpty && <span className="chip"><Ic n="empty" cls="ic-sm" /> akun kosong</span>}
                {a.stale && <span className="chip warn"><Ic n="warn" cls="ic-sm" />
                  data basi · {ageLabel(a.dataAgeMinutes)}</span>}</h4>
              <div className="num">{fmtNum(a.equity)} {a.account.currency}</div>
              <div className="mut">
                = {fmtMoney(convert(a.equity, a.account.currency, patokan, fx.rate), patokan)}
                {' · '}melayang <span className={tone(a.floating)}>
                  {fmtMoney(a.floating, a.account.currency, true)}</span>
                {' · '}terealisasi <span className={tone(a.realizedToday)}>
                  {fmtMoney(a.realizedToday, a.account.currency, true)}</span>
                {' · '}margin bebas {fmtNum(a.freeMargin)} {a.account.currency}
                {a.marginLevel != null
                  ? ` · level ${fmtNum(a.marginLevel, 2)}%` : ' · level —'}
              </div>
              <div className="mut">Data terakhir {fmtTime(a.account.last_data_at)}
                {' · '}{ageLabel(a.dataAgeMinutes)} · {a.positionCount} posisi
                {a.riskUncounted > 0 && ` · ⚠ ${a.riskUncounted} tanpa SL`}
                {a.isEmpty && ' · balance 0, tanpa posisi'}</div>
            </button>
          ))}
          {s.rak === 'uji_demo' && (
            <div className="tile">
              <h4>Terminal analis shadow · 6 bot</h4>
              <div className="num">tanpa akun uang</div>
              <div className="mut">account_id null eksplisit — nilai kosong,
                bukan nol menyamar · tidak masuk total rak mana pun</div>
            </div>
          )}
        </div>
      </div>
    ),
    kesehatan: (
      <EaTiles key="kesehatan" data={data} rak={props.rak} fx={fx}
        patokan={patokan} dailyLimit={limit} />
    ),
    pending: (
      <div key="pending" className="card">
        <h2>Order pending — tampil terpisah</h2>
        {data.pending_orders
          .filter(o => s.accounts.some(a => a.account.account_id === o.account_id))
          .map(o => {
            const acc = data.accounts.find(a => a.account_id === o.account_id)!
            return (
              <div key={o.order_id} className="kv">
                <span><b>{o.symbol} {o.type}</b> · {acc.display_name} ·
                  lot {fmtNum(o.volume_lot, 2)} · pemicu {o.trigger_price} ·
                  SL {o.sl ?? 'tanpa SL'} / TP {o.tp ?? '—'}</span>
                <span>planned margin {fmtNum(o.planned_margin)} {acc.currency}
                  {' = '}{fmtMoney(convert(o.planned_margin, acc.currency, patokan, fx.rate), patokan)}</span>
              </div>
            )
          })}
        {data.pending_orders.every(
          o => !s.accounts.some(a => a.account.account_id === o.account_id)) && (
          <p className="mut">Tidak ada order pending di rak ini.</p>)}
        <p className="mut">Pending tidak masuk margin terpakai, equity,
          atau P/L, dan tidak mengurangi margin bebas. Total planned
          {' '}{fmtMoney(s.pendingPlanned, patokan)}.</p>
      </div>
    ),
    investasi: (
      <div key="investasi" className="card empty">
        <div className="ic"><Ic n="gem" cls="ic-lg" /></div>
        <p><b>Modul Investasi belum dibangun.</b></p>
        <p>Placeholder kosong rapi; tidak masuk total trading.</p>
      </div>
    ),
  }
  const order = props.cardOrder.filter(id => sections[id])
  const rest = Object.keys(sections).filter(id => !order.includes(id))

  return (
    <div className="cols">
      <div className="colstack">
        {[...order, ...rest].map(id => sections[id])}
      </div>
      <div className="colstack">
        <div className="card">
          <div className="kick">Ringkasan akun · {rakLabel}</div>
          <div className="kv"><span>Ekuitas</span><b>{fmtMoney(s.equity, patokan)}</b></div>
          <div className="kv"><span>Saldo</span><b>{fmtMoney(balance, patokan)}</b></div>
          <div className="kv"><span>P/L melayang</span>
            <span className={tone(s.floating)}>{fmtMoney(s.floating, patokan, true)}</span></div>
          <div className="kv"><span>Margin terpakai</span><b>{fmtMoney(s.margin, patokan)}</b></div>
          <div className="kv"><span>Margin bebas</span><b>{fmtMoney(s.freeMargin, patokan)}</b></div>
          <div className="kv"><span>Level margin</span>
            <b>{marginLevel == null ? '—' : `${fmtNum(marginLevel, 2)}%`}</b></div>
          <div className="kv"><span>Risiko terbuka (SL)</span>
            <span><b>{fmtMoney(s.risk, patokan)}</b>
              {s.riskUncounted > 0 && <> + <span className="chip warn">
                <Ic n="warn" cls="ic-sm" /> {s.riskUncounted} tidak terhitung</span></>}</span></div>
          <div className="kick" style={{ marginTop: 14 }}>Pemakaian margin</div>
          <div className="bar"><i style={{ width: `${Math.min(100, marginUse ?? 0)}%` }} /></div>
          <div className="mut">{marginUse == null ? '—'
            : `${fmtNum(marginUse, 1)}% dari ekuitas`} · pending tidak masuk margin</div>
          <div className="kick" style={{ marginTop: 14 }}>
            Batas rugi harian (rancangan)</div>
          {limitUsed != null ? (
            <>
              <div className="bar"><i
                className={limitUsed >= 100 ? 'badb' : limitUsed >= 50 ? 'warnb' : ''}
                style={{ width: `${Math.min(100, limitUsed)}%` }} /></div>
              <div className="mut">Melayang {fmtMoney(s.floating, patokan, true)}
                {' '}dari batas −{fmtMoney(limit, 'IDR')} ({fmtNum(Math.round(limitUsed))}%)
                · label rancangan, belum tersambung</div>
            </>
          ) : (
            <div className="mut">Batas belum diatur — atur sebagai
              rancangan di Pengaturan (belum tersambung).</div>
          )}
        </div>
        <div className="card">
          <b>Posisi terbuka terakhir</b>{' '}
          <span className={`chip ${props.rak === 'live' ? 'ok' : 'warn'}`}>
            {props.rak === 'live' ? 'RAK LIVE' : 'RAK UJI/DEMO'}</span>
          <div style={{ marginTop: 12 }}>
            {recentPositions.map(p => {
              const acc = data.accounts.find(a => a.account_id === p.account_id)!
              return (
                <div key={p.position_id} className="kv">
                  <span>{p.symbol} · {acc.masked_label} · {p.side === 'buy' ? 'beli' : 'jual'}
                    {' '}{fmtNum(p.volume_lot, 2)}</span>
                  <span className={tone(p.floating_pl)}>
                    {fmtMoney(p.floating_pl, acc.currency, true)}</span>
                </div>
              )
            })}
            {recentPositions.length === 0 && (
              <p className="mut">Belum ada posisi terbuka di {rakLabel}.</p>)}
          </div>
          {lastDeal && (
            <p className="mut" style={{ margin: '10px 0 0' }}>
              Deal terakhir: {lastDeal.symbol} tutup{' '}
              <span className={tone(lastDeal.realized_pl_net)}>
                {fmtMoney(lastDeal.realized_pl_net,
                  data.accounts.find(a => a.account_id === lastDeal.account_id)!.currency,
                  true)}</span>
              {' '}({data.accounts.find(a => a.account_id === lastDeal.account_id)!.masked_label},
              {' '}{dateInTokyo(lastDeal.closed_at) === data.metadata.business_date
                ? 'hari ini Asia/Tokyo' : lastDeal.closed_at.slice(0, 10)},
              incl. swap/komisi).</p>
          )}
          <p style={{ margin: '12px 0 0' }}>
            <button className="btn outline" onClick={props.onGoTrading}>
              Buka Trading</button></p>
        </div>
        <div className="card">
          <span className={`chip ${s.hasStale || fx.stale ? 'warn' : 'ok'}`}>
            <Ic n={s.hasStale || fx.stale ? 'warn' : 'check'} cls="ic-sm" />
            {s.hasStale || fx.stale ? 'Keadaan data/kurs basi' : 'Data segar'}</span>
          <p className="mut" style={{ margin: '8px 0 0' }}>
            Waktu data terakhir selalu tampil: {fmtTime(data.metadata.generated_at)}.
            Bila data melewati ambang basi, banner ikon + teks tampil,
            akun basi tetap masuk total berlabel + subtotal basi
            terpisah. Tidak pernah diam-diam.</p>
        </div>
      </div>
    </div>
  )
}

function Trading(props: {
  data: Dataset; rak: Rak; summary: RakSum; fx: Fx; patokan: Currency
  query: string; dailyLimit: number | null
  onOpenAccount: (id: string) => void
}) {
  const { data, summary: s, fx, patokan } = props
  const [fAccount, setFAccount] = useState('semua')
  const [fSymbol, setFSymbol] = useState('semua')
  const [fEa, setFEa] = useState('semua')
  const [fStatus, setFStatus] = useState('semua')
  const rakLabel = s.rak === 'live' ? 'Rak Live' : 'Rak Uji/Demo'
  const accountIds = new Set(s.accounts.map(a => a.account.account_id))
  const allPositions = data.positions.filter(p => accountIds.has(p.account_id))
  const symbols = [...new Set(allPositions.map(p => p.symbol))]
  const eaNames = [...new Set(data.eas
    .filter(e => e.account_id != null && accountIds.has(e.account_id))
    .map(e => e.name))]
  const q = props.query.trim().toLowerCase()
  const positions = allPositions.filter(p => {
    const acc = data.accounts.find(a => a.account_id === p.account_id)!
    const ea = data.eas.find(e =>
      e.account_id === p.account_id && e.magic === p.magic)
    const st = ea ? eaStatus(data, ea).code : 'berjalan'
    if (fAccount !== 'semua' && p.account_id !== fAccount) return false
    if (fSymbol !== 'semua' && p.symbol !== fSymbol) return false
    if (fEa !== 'semua' && ea?.name !== fEa) return false
    if (fStatus !== 'semua' && st !== fStatus) return false
    if (q && !`${p.symbol} ${acc.masked_label} ${acc.display_name} ${ea?.name ?? ''}`
      .toLowerCase().includes(q)) return false
    return true
  })
  const deals = data.closed_deals
    .filter(d => accountIds.has(d.account_id))
    .sort((a, b) => b.closed_at.localeCompare(a.closed_at))
  const terminals = data.terminals.filter(t =>
    t.account_id != null ? accountIds.has(t.account_id) : props.rak === 'uji_demo')

  return (
    <div className="colstack">
      <div className="card">
        <b>Posisi terbuka — {rakLabel}</b>{' '}
        <span className="mut">melayang total{' '}
          <span className={tone(s.floating)}>{fmtMoney(s.floating, patokan, true)}</span>
          {' '}· baris Live dan Demo tidak pernah satu tabel</span>
        <div className="pills">
          <span className="pill on">Rak: {s.rak === 'live' ? 'Live' : 'Uji/Demo'}</span>
          <select className="pill" aria-label="Filter akun" value={fAccount}
            onChange={e => setFAccount(e.target.value)}>
            <option value="semua">Akun: semua</option>
            {s.accounts.map(a => (
              <option key={a.account.account_id} value={a.account.account_id}>
                Akun: {a.account.masked_label}</option>
            ))}
          </select>
          <select className="pill" aria-label="Filter simbol" value={fSymbol}
            onChange={e => setFSymbol(e.target.value)}>
            <option value="semua">Simbol: semua</option>
            {symbols.map(sym => <option key={sym} value={sym}>Simbol: {sym}</option>)}
          </select>
          <select className="pill" aria-label="Filter EA" value={fEa}
            onChange={e => setFEa(e.target.value)}>
            <option value="semua">EA: semua</option>
            {eaNames.map(n => <option key={n} value={n}>EA: {n}</option>)}
          </select>
          <select className="pill" aria-label="Filter status" value={fStatus}
            onChange={e => setFStatus(e.target.value)}>
            <option value="semua">Status: semua</option>
            <option value="berjalan">Status: Berjalan</option>
            <option value="jeda">Status: Jeda</option>
            <option value="peringatan">Status: Peringatan</option>
            <option value="error">Status: Error</option>
            <option value="terputus">Status: Terputus</option>
          </select>
          <span className="pill">Tanggal: hari ini (Asia/Tokyo)</span>
          {q && <span className="chip">pencarian: “{props.query}”</span>}
        </div>
        <div className="scrollx"><table>
          <thead><tr><th>Akun / EA</th><th>Simbol</th><th>Arah</th>
            <th className="r">Lot</th><th className="r">Harga buka</th>
            <th className="r">Harga kini</th><th className="r">SL / TP</th>
            <th>Status</th><th className="r">P/L melayang</th></tr></thead>
          <tbody>
            {positions.map(p => {
              const acc = data.accounts.find(a => a.account_id === p.account_id)!
              const ea = data.eas.find(e =>
                e.account_id === p.account_id && e.magic === p.magic)
              return (
                <tr key={p.position_id}>
                  <td>{acc.masked_label} · {ea?.name ?? 'tanpa EA'}</td>
                  <td>{p.symbol}</td>
                  <td>{p.side === 'buy' ? 'beli' : 'jual'}</td>
                  <td className="r">{fmtNum(p.volume_lot, 2)}</td>
                  <td className="r">{p.open_price}</td>
                  <td className="r">{p.current_price}</td>
                  <td className="r">{p.sl == null
                    ? <span className="chip warn"><Ic n="warn" cls="ic-sm" /> tanpa SL</span>
                    : p.sl} / {p.tp ?? '—'}</td>
                  <td>{ea ? <StChip st={eaStatus(data, ea)} /> : '—'}</td>
                  <td className={`r ${tone(p.floating_pl)}`}>
                    {fmtMoney(p.floating_pl, acc.currency, true)}</td>
                </tr>
              )
            })}
            {positions.length === 0 && (
              <tr><td colSpan={9}>Belum ada posisi terbuka di {rakLabel}
                {' '}yang cocok dengan filter.</td></tr>
            )}
          </tbody>
        </table></div>
        <p className="mut">Risiko terbuka dari jarak SL{' '}
          {fmtMoney(s.risk, patokan)}
          {s.riskUncounted > 0 && <> + <span className="chip warn">
            <Ic n="warn" cls="ic-sm" /> {s.riskUncounted} tidak terhitung</span>
            {' '}(tanpa SL, bukan nol)</>}.
          Pending {fmtMoney(s.pendingPlanned, patokan)} tampil terpisah,
          tidak masuk margin. Floating murni selisih harga; swap terpisah.</p>
      </div>

      <div className="pair">
        <div className="card">
          <b>Deal terakhir — {rakLabel}</b>
          <div style={{ marginTop: 12 }}>
            {deals.slice(0, 5).map(d => {
              const acc = data.accounts.find(a => a.account_id === d.account_id)!
              return (
                <div key={d.deal_id} className="kv">
                  <span>{d.symbol} · {acc.masked_label} · tutup{' '}
                    {dateInTokyo(d.closed_at) === data.metadata.business_date
                      ? 'hari ini' : d.closed_at.slice(0, 10)}</span>
                  <span className={tone(d.realized_pl_net)}>
                    {fmtMoney(d.realized_pl_net, acc.currency, true)}</span>
                </div>
              )
            })}
            {deals.length === 0 && <p className="mut">Belum ada deal tutup.</p>}
          </div>
          <p className="mut" style={{ margin: '8px 0 0' }}>
            Terealisasi hari ini{' '}
            <span className={tone(s.realizedToday)}>
              {fmtMoney(s.realizedToday, patokan, true)}</span>
            {' '}(tanggal Asia/Tokyo, incl. swap/komisi;
            deposit/withdraw bukan P/L).</p>
        </div>
        <div className="card">
          <b>Akun {rakLabel}</b>
          <div className="tiles" style={{ marginTop: 12 }}>
            {s.accounts.map(a => (
              <button key={a.account.account_id} className="tile account-card"
                onClick={() => props.onOpenAccount(a.account.account_id)}>
                <h4>{a.account.display_name} — {eaLabel(data, a.account.account_id)}
                  {a.isEmpty && <span className="chip"><Ic n="empty" cls="ic-sm" /> akun kosong</span>}
                  {a.stale && <span className="chip warn"><Ic n="warn" cls="ic-sm" /> basi</span>}</h4>
                <div className="num">{fmtNum(a.equity)} {a.account.currency}</div>
                <div className="mut">data {fmtTime(a.account.last_data_at)} ·
                  {' '}{a.positionCount} posisi · ketuk untuk detail</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <EaTiles data={data} rak={props.rak} fx={fx} patokan={patokan}
        dailyLimit={props.dailyLimit} />

      <div className="card">
        <b>Kesehatan terminal — {rakLabel}</b>
        <div className="tiles" style={{ marginTop: 12 }}>
          {terminals.map(t => (
            <div key={t.terminal_id} className="tile">
              <h4>{t.label}</h4>
              <p className="row" style={{ margin: '6px 0' }}>
                <span className={`chip ${t.connected ? 'ok' : 'bad'}`}>
                  <Ic n={t.connected ? 'check' : 'ban'} cls="ic-sm" />
                  {t.connected ? 'terminal terhubung' : 'terminal terputus'}</span>
                <span className={`chip ${t.algo_trading ? 'ok' : 'bad'}`}>
                  <Ic n={t.algo_trading ? 'check' : 'x'} cls="ic-sm" />
                  Algo Trading: {t.algo_trading ? 'AKTIF' : 'MATI'}</span>
              </p>
              <div className="mut">Data terakhir {fmtTime(t.last_data_at)}
                {t.last_error && ` · error: ${t.last_error}`}
                {t.account_id == null && ' · tanpa akun uang'}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="tiles">
        <div className="tile">
          <span className="chip off"><Ic n="empty" cls="ic-sm" /> Keadaan kosong</span>
          <p className="mut">“Belum ada posisi terbuka di {rakLabel}.” —
            teks jelas, bukan tabel kosong membingungkan.</p></div>
        <div className="tile">
          <span className="chip bad"><Ic n="x" cls="ic-sm" /> Keadaan error</span>
          <p className="mut">“Gagal memuat posisi — data terakhir
            {' '}{fmtTime(data.metadata.generated_at)} tetap ditampilkan
            berlabel.” + tombol coba lagi.</p></div>
        <div className="tile">
          <span className="chip bad"><Ic n="ban" cls="ic-sm" /> Keadaan terputus</span>
          <p className="mut">“Terminal terputus — angka dibekukan dan
            ditandai basi, bukan dianggap segar.”</p></div>
      </div>
    </div>
  )
}

function DetailAkun(props: {
  data: Dataset; accountId: string; fx: Fx; patokan: Currency
  clock: string; staleMin: number; onBack: () => void
}) {
  const { data } = props
  const account = data.accounts.find(a => a.account_id === props.accountId)!
  const s = accountSummary(data, account, props.clock, props.staleMin)
  const cur = account.currency
  const positions = data.positions.filter(p => p.account_id === account.account_id)
  const pendings = data.pending_orders.filter(o => o.account_id === account.account_id)
  const deals = data.closed_deals.filter(d => d.account_id === account.account_id)
  const kpis: Array<[string, string, string]> = [
    ['Ekuitas', `${fmtNum(s.equity)} ${cur}`,
      `= ${fmtMoney(convert(s.equity, cur, props.patokan, props.fx.rate), props.patokan)}`],
    ['Saldo', `${fmtNum(account.balance)} ${cur}`,
      `melayang ${fmtMoney(s.floating, cur, true)} · swap ${fmtMoney(s.swap, cur, true)} · bersih ${fmtMoney(s.floatingBersih, cur, true)}`],
    ['Margin', `${fmtNum(s.margin)} ${cur}`,
      s.marginLevel != null
        ? `level ${fmtNum(s.marginLevel, 2)}% · pending di luar margin`
        : 'level — · pending di luar margin'],
    ['Margin bebas', `${fmtNum(s.freeMargin)} ${cur}`,
      `risiko SL ${fmtNum(s.risk)} ${cur}${s.riskUncounted
        ? ` + ${s.riskUncounted} tidak terhitung` : ''}`],
  ]
  return (
    <div className="colstack">
      <div className="card">
        <button className="btn ghost" onClick={props.onBack}>← Kembali ke Trading</button>
        <h2 style={{ marginTop: 12 }}>{account.display_name} — {eaLabel(data, account.account_id)}
          {' · '}{cur}
          {s.isEmpty && <> <span className="chip"><Ic n="empty" cls="ic-sm" /> akun kosong</span></>}
          {s.stale && <> <span className="chip warn"><Ic n="warn" cls="ic-sm" />
            data basi · {ageLabel(s.dataAgeMinutes)}</span></>}</h2>
        <p className="mut">{account.rak === 'live'
          ? 'RAK LIVE — UANG ASLI' : 'RAK UJI/DEMO — BUKAN UANG ASLI'}
          {' · '}data terakhir {fmtTime(account.last_data_at)}
          {' · '}{ageLabel(s.dataAgeMinutes)}</p>
        <p className="audit">Audit: {auditChain([s], props.patokan, props.fx)}
          {' · '}patokan {props.patokan}</p>
        <div className="tiles" style={{ marginTop: 12 }}>
          {kpis.map(([label, value, sub]) => (
            <div key={label} className="tile">
              <div className="kick">{label}</div>
              <div className="num">{value}</div>
              <div className="mut">{sub}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h3>Posisi terbuka</h3>
        <div className="scrollx"><table>
          <thead><tr><th>Simbol</th><th>Arah</th><th className="r">Lot</th>
            <th className="r">Harga buka</th><th className="r">Harga kini</th>
            <th>SL / TP</th><th className="r">Floating</th>
            <th className="r">Swap</th></tr></thead>
          <tbody>
            {positions.map(p => (
              <tr key={p.position_id}>
                <td>{p.symbol}</td>
                <td>{p.side === 'buy' ? 'beli' : 'jual'}</td>
                <td className="r">{fmtNum(p.volume_lot, 2)}</td>
                <td className="r">{p.open_price}</td>
                <td className="r">{p.current_price}</td>
                <td>{p.sl ?? 'tanpa SL (tidak terhitung)'} / {p.tp ?? '—'}</td>
                <td className={`r ${tone(p.floating_pl)}`}>
                  {fmtMoney(p.floating_pl, cur, true)}</td>
                <td className="r">{fmtMoney(p.swap, cur, true)}</td>
              </tr>
            ))}
            {positions.length === 0 && (
              <tr><td colSpan={8}>Tidak ada posisi terbuka.</td></tr>)}
          </tbody>
        </table></div>
        <h3 style={{ marginTop: 20 }}>Order pending — terpisah dari margin</h3>
        {pendings.length === 0 && <p className="mut">Tidak ada order pending.</p>}
        {pendings.map(o => (
          <div key={o.order_id} className="kv">
            <span>{o.symbol} {o.type} · harga {o.trigger_price} ·
              SL {o.sl ?? 'tanpa SL'} / TP {o.tp ?? '—'} ·
              lot {fmtNum(o.volume_lot, 2)}</span>
            <span>planned margin {fmtNum(o.planned_margin)} {cur} ·
              kedaluwarsa {o.expires_at.slice(0, 10)}</span>
          </div>
        ))}
        <h3 style={{ marginTop: 20 }}>Deal tutup terakhir</h3>
        <div className="scrollx"><table>
          <thead><tr><th>Simbol</th><th>Tutup (JST)</th>
            <th className="r">Profit</th><th className="r">Swap</th>
            <th className="r">Komisi</th><th className="r">Bersih</th>
            <th>Hari ini?</th></tr></thead>
          <tbody>
            {deals.map(d => (
              <tr key={d.deal_id}>
                <td>{d.symbol} {d.side}</td>
                <td>{d.closed_at.slice(0, 16).replace('T', ' ')}</td>
                <td className="r">{fmtMoney(d.profit, cur, true)}</td>
                <td className="r">{fmtMoney(d.swap, cur, true)}</td>
                <td className="r">{fmtMoney(d.commission, cur, true)}</td>
                <td className={`r ${tone(d.realized_pl_net)}`}>
                  {fmtMoney(d.realized_pl_net, cur, true)}</td>
                <td>{dateInTokyo(d.closed_at) === data.metadata.business_date
                  ? 'ya' : 'bukan'}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <p className="mut">Terealisasi hari ini (Asia/Tokyo, incl.
          swap/komisi): {fmtMoney(s.realizedToday, cur, true)}.
          Deposit/withdraw bukan P/L. IDR tanpa desimal; pembulatan
          hanya tampilan.</p>
      </div>
    </div>
  )
}

const PLACEHOLDERS: Record<string, { icon: string; text: string }> = {
  investasi: { icon: 'gem', text: 'Belum ada holding/watchlist di prototipe. Tidak masuk total trading Rak Live maupun Rak Uji/Demo.' },
  kas: { icon: 'wallet', text: 'Modul kas, bank, dan e-wallet belum dibangun. Tidak ada saldo nol yang menyesatkan.' },
  utang: { icon: 'swap', text: 'Modul utang & piutang belum dibangun. Placeholder kosong rapi sampai modulnya dibuat.' },
  pemasukan: { icon: 'plusminus', text: 'Modul pemasukan & pengeluaran belum dibangun. Placeholder kosong rapi sampai modulnya dibuat.' },
  laporan: { icon: 'chart', text: 'Modul laporan belum dibangun. Periode laporan di Pengaturan tersimpan lokal, belum menghasilkan laporan.' },
  profil: { icon: 'user', text: 'Profil tunggal dummy di prototipe. Platform nantinya publik multi-profil: perlu auth, isolasi data per profil, dan setting per profil — sengaja belum dibangun (tanpa auth/backend) di gelombang ini.' },
}
function Placeholder({ view, rak }: { view: View; rak: Rak }) {
  const p = PLACEHOLDERS[view]
  return (
    <div className="card empty">
      <div className="ic"><Ic n={p.icon} cls="ic-lg" /></div>
      <p><b>Modul {VIEW_LABEL[view]} belum dibangun.</b></p>
      <p>{p.text}</p>
      <p><span className={`chip ${rak === 'live' ? 'ok' : 'warn'}`}>
        <Ic n="dot" cls="ic-sm" />
        {rak === 'live' ? 'RAK LIVE — uang asli' : 'RAK UJI/DEMO — bukan uang asli'}
      </span></p>
    </div>
  )
}

function TargetCatatan(props: {
  targets: Target[]; setTargets: (t: Target[]) => void
  liveEquityIdr: number | null
}) {
  const [form, setForm] = useState({ note: '', value: '', date: '2027-03-31' })
  const [editId, setEditId] = useState<string | null>(null)
  const save = () => {
    const value = Number(form.value)
    if (!form.note.trim() || !(value > 0)) {
      alert('Isi catatan dan nilai target (Rp) yang valid.'); return
    }
    if (editId) {
      props.setTargets(props.targets.map(t => t.target_id === editId
        ? { ...t, note: form.note, target_value_idr: value, target_date: form.date }
        : t))
      setEditId(null)
    } else {
      props.setTargets([...props.targets, {
        target_id: `target-${Date.now()}`, scope_rak: 'live',
        metric: 'equity_idr', target_value_idr: value,
        target_date: form.date, note: form.note,
      }])
    }
    setForm({ note: '', value: '', date: '2027-03-31' })
  }
  return (
    <div className="colstack">
      <div className="card">
        <h2>Target / catatan (lokal per perangkat)</h2>
        {props.targets.map(t => {
          const pct = props.liveEquityIdr != null
            ? props.liveEquityIdr / t.target_value_idr * 100 : null
          return (
            <div key={t.target_id} className="tile" style={{ marginBottom: 12 }}>
              <b>{t.note}</b>
              <div>Target ekuitas Rak Live {fmtMoney(t.target_value_idr, 'IDR')}
                {' '}pada {t.target_date}
                {pct != null && ` · capaian dummy saat ini ${fmtNum(pct, 1)}%`
                  + ` (${fmtMoney(props.liveEquityIdr, 'IDR')})`}</div>
              {pct != null && (
                <div className="bar"><i style={{ width: `${Math.min(100, pct)}%` }} /></div>)}
              <div className="row">
                <button className="btn ghost" onClick={() => {
                  setEditId(t.target_id)
                  setForm({ note: t.note, value: String(t.target_value_idr), date: t.target_date })
                }}>Ubah</button>
                <button className="btn ghost" onClick={() => {
                  if (window.confirm('Hapus target/catatan ini?')) {
                    props.setTargets(props.targets.filter(x => x.target_id !== t.target_id))
                  }
                }}>Hapus</button>
              </div>
            </div>
          )
        })}
        <h3>{editId ? 'Ubah target/catatan' : 'Tambah target/catatan'}</h3>
        <div className="row">
          <label className="field">Catatan
            <input value={form.note}
              onChange={e => setForm({ ...form, note: e.target.value })} /></label>
          <label className="field">Nilai target (Rp)
            <input inputMode="numeric" value={form.value}
              onChange={e => setForm({ ...form, value: e.target.value })} /></label>
          <label className="field">Tanggal target
            <input type="date" value={form.date}
              onChange={e => setForm({ ...form, date: e.target.value })} /></label>
          <button className="btn primary" onClick={save}>
            {editId ? 'Simpan perubahan' : 'Tambah'}</button>
        </div>
      </div>
    </div>
  )
}

const STATUS_LABEL: Record<string, string> = {
  berfungsi: 'BERFUNGSI',
  tersimpan: 'TERSIMPAN — BELUM BERAKSI',
  rancangan: 'RANCANGAN — BELUM TERSAMBUNG',
}
const STATUS_TAG: Record<string, string> = {
  berfungsi: 'fn', tersimpan: 'sv', rancangan: 'ds',
}

function Pengaturan(props: {
  values: SettingValues
  setSetting: (def: SettingDef, value: unknown) => boolean
  resetAll: () => void
  changeLog: ChangeLogEntry[]
  fx: Fx
}) {
  const groups = [...new Set(SETTINGS_REGISTRY.map(d => d.group))]
  return (
    <div className="colstack">
      <div className="card">
        <p className="mut" style={{ marginTop: 0 }}>
          Registry terpusat: halaman ini dibangkitkan dari definisi
          setting. Nilai lokal per perangkat; tidak ada kredensial,
          tidak ada kontrol eksekusi uang (order/transfer/withdraw).</p>
        {groups.map(group => (
          <div key={group}>
            <div className="kick" style={{ margin: '18px 0 8px' }}>{group}</div>
            {SETTINGS_REGISTRY.filter(d => d.group === group).map(def => (
              <div key={def.id} className="setrow">
                <span style={{ flex: '1 1 320px' }}>
                  <b>{def.label}</b>{' '}
                  <span className="mut">{def.desc}</span>
                </span>
                <span className="row">
                  <span className={`tag ${STATUS_TAG[def.status]}`}>
                    {STATUS_LABEL[def.status]}</span>
                  <SettingControl def={def} value={props.values[def.id]}
                    onChange={v => props.setSetting(def, v)} fx={props.fx} />
                </span>
              </div>
            ))}
          </div>
        ))}
        <div className="setrow">
          <span><b>Reset semua ke bawaan aman</b></span>
          <button className="pill" onClick={props.resetAll}>Reset</button>
        </div>
        <p className="mut">Tidak ada kontrol eksekusi uang
          (order/transfer/withdraw) di mana pun. Kontrol EA/risk hanya
          rancangan berlabel + konfirmasi + catatan lokal.</p>
      </div>
      <div className="card">
        <h3>Catatan perubahan lokal</h3>
        {props.changeLog.length === 0 && <p className="mut">Belum ada perubahan.</p>}
        <ul className="log">
          {props.changeLog.slice(0, 20).map((e, i) => (
            <li key={i}>{e.at.slice(0, 19).replace('T', ' ')} · {e.setting_id}:
              {' '}{JSON.stringify(e.old_value)} → {JSON.stringify(e.new_value)}
              {' '}({e.source})</li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function SettingControl(props: {
  def: SettingDef; value: unknown
  onChange: (v: unknown) => boolean
  fx: Fx
}) {
  const { def, value } = props
  const [draft, setDraft] = useState('')
  if (def.type === 'enum') {
    return (
      <select aria-label={def.label} value={String(value ?? '')}
        onChange={e => props.onChange(e.target.value)}>
        {def.options!.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    )
  }
  if (def.type === 'number') {
    return (
      <span className="row">
        <input aria-label={def.label} inputMode="numeric"
          placeholder={value == null ? '(kosong)' : String(value)}
          value={draft} onChange={e => setDraft(e.target.value)} />
        <span className="mut">{def.unit}</span>
        <button className="btn ghost" onClick={() => {
          if (props.onChange(draft.trim() === '' ? null : Number(draft))) setDraft('')
        }}>Simpan</button>
      </span>
    )
  }
  if (def.type === 'fx-manual') {
    const manual = value as { rate: number; active_since: string } | null
    return (
      <span className="row">
        <span className="mut">Efektif: {props.fx.rate == null
          ? 'tidak tersedia (total tidak lengkap)'
          : `1 USD = Rp${fmtNum(props.fx.rate)} · ${props.fx.mode}`}
          {manual && ` · manual aktif sejak ${manual.active_since.slice(0, 10)}`}
        </span>
        <input aria-label={def.label} inputMode="numeric"
          placeholder="kurs manual, kosong = simulasi"
          value={draft} onChange={e => setDraft(e.target.value)} />
        <button className="btn ghost" onClick={() => {
          const v = draft.trim() === '' ? null
            : { rate: Number(draft), active_since: ds.metadata.business_date }
          if (v && !(v.rate > 0)) { alert('Kurs harus angka positif.'); return }
          if (props.onChange(v)) setDraft('')
        }}>Simpan</button>
      </span>
    )
  }
  if (def.type === 'account-visibility') {
    const vis = (value as Record<string, boolean>) ?? {}
    return (
      <span className="row">
        {ds.accounts.map(a => (
          <label key={a.account_id} className="check">
            <input type="checkbox" checked={vis[a.account_id] !== false}
              onChange={e => props.onChange(
                { ...vis, [a.account_id]: e.target.checked })} />
            {a.display_name}
          </label>
        ))}
      </span>
    )
  }
  if (def.type === 'card-order') {
    const order = (value as string[]) ?? []
    const move = (i: number, dir: number) => {
      const next = [...order]
      const j = i + dir
      if (j < 0 || j >= next.length) return
      ;[next[i], next[j]] = [next[j], next[i]]
      props.onChange(next)
    }
    return (
      <ol className="order-list">
        {order.map((id, i) => (
          <li key={id}>{CARD_SECTIONS[id] ?? id}{' '}
            <button className="btn ghost" aria-label="Naik"
              onClick={() => move(i, -1)}>↑</button>{' '}
            <button className="btn ghost" aria-label="Turun"
              onClick={() => move(i, 1)}>↓</button>
          </li>
        ))}
      </ol>
    )
  }
  if (def.type === 'ea-risk') {
    const risks = (value as Record<string, number>) ?? {}
    return <EaRiskControl risks={risks} onChange={props.onChange} />
  }
  return null
}

function EaRiskControl(props: {
  risks: Record<string, number>
  onChange: (v: unknown) => boolean
}) {
  const [eaId, setEaId] = useState(ds.eas[0].ea_id)
  const [draft, setDraft] = useState('')
  return (
    <span>
      <span className="row">
        <select aria-label="Pilih EA" value={eaId}
          onChange={e => setEaId(e.target.value)}>
          {ds.eas.map(e => (
            <option key={e.ea_id} value={e.ea_id}>
              {e.name} · {e.account_id ?? 'shadow (tanpa akun)'}
            </option>
          ))}
        </select>
        <input aria-label="Risk persen rancangan" inputMode="decimal"
          placeholder="risk % (rancangan)"
          value={draft} onChange={e => setDraft(e.target.value)} />
        <button className="btn ghost" onClick={() => {
          const v = Number(draft)
          if (!(v >= 0 && v <= 100)) { alert('Risk harus 0–100%.'); return }
          if (props.onChange({ ...props.risks, [eaId]: v })) setDraft('')
        }}>Simpan rancangan</button>
      </span>
      <span className="mut">Tersimpan lokal sebagai rancangan saja:{' '}
        {Object.entries(props.risks).length === 0
          ? 'belum ada nilai.'
          : Object.entries(props.risks)
            .map(([k, v]) => `${k} = ${v}%`).join(', ')}
        {' '}Tidak tersambung ke EA, tidak mengeksekusi uang.</span>
    </span>
  )
}
