import { useEffect, useMemo, useState, type ReactElement } from 'react'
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

type View = 'ringkasan' | 'akun' | 'target' | 'pengaturan' | 'investasi'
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

const NUM_WORDS: Record<number, string> = {
  1: 'satu', 2: 'dua', 3: 'tiga', 4: 'empat', 5: 'lima', 6: 'enam',
}
// Nama EA per akun untuk kartu akun (inventaris blueprint §13).
function eaLabel(data: Dataset, accountId: string): string {
  const eas = data.eas.filter(e => e.account_id === accountId)
  if (eas.length === 0) return 'tanpa EA'
  if (eas.length === 1) return eas[0].name
  return `${NUM_WORDS[eas.length] ?? eas.length} EA (${eas.map(e => e.name).join(', ')})`
}
const ageLabel = (minutes: number) =>
  `umur data ${Math.max(0, Math.round(minutes))} menit`

// Rantai audit dengan angka antara, mengikuti patokan terpilih.
// IDR: "123.000 USC (#100) + 76.000 USC (#887) = 199.000 USC ÷ 100 =
// 1.990 USD × 16.000 = Rp31.840.000". Patokan USD berhenti di USD,
// tanpa bunyi "× kurs ke IDR".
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
  if (cur === 'USC') {
    chain += ` ÷ 100 = ${usd == null ? '?' : fmtNum(usd)} USD`
  }
  if (patokan === 'IDR') {
    chain += fx.rate == null
      ? ' × kurs (tidak tersedia — total tidak lengkap)'
      : ` × ${fmtNum(fx.rate)} = ${fmtMoney(convert(totalNative, cur, 'IDR', fx.rate), 'IDR')}`
  } else if (patokan === 'USD' && cur !== 'USC') {
    chain += ` = ${fmtMoney(usd, 'USD')}`
  }
  return chain
}

// Skenario data segar S1 (sepuluh-skenario-wajib.md): refresh simulasi
// pertama menerapkan patch ini supaya angka terlihat berubah; dataset
// v3 beku tidak diubah, ini salinan simulasi berlabel di UI.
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
  // 0 = snapshot dasar v3; 1 = skenario data segar S1 sudah diterapkan.
  const [simStep, setSimStep] = useState(0)
  const data = useMemo(
    () => (simStep === 0 ? ds : applyFreshScenario(ds)), [simStep])

  useEffect(() => {
    saveStored({ version: 1, values, changeLog, targets })
  }, [values, changeLog, targets])

  const refreshSec = Number(values.refresh_interval_seconds ?? 60)
  // Refresh simulasi: yang pertama menerapkan skenario data segar S1
  // (angka berubah), berikutnya hanya memajukan jam simulasi dan angka
  // tetap sampai ada data baru — berlabel jujur di header.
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
    () => rakSummary(data, 'live', visibility, 'IDR', fx, clock, staleMin),
    [data, visibility, fx, clock, staleMin])

  const setSetting = (def: SettingDef, value: unknown, source = 'pengguna') => {
    const err = validateValue(def, value)
    if (err) { alert(`${def.label}: ${err}`); return false }
    if (def.audit) {
      const ok = window.confirm(
        `Ubah "${def.label}"?\n\n${def.status === 'rancangan'
          ? 'Ini rancangan berlabel, belum tersambung ke EA mana pun dan tidak mengeksekusi uang. '
          : ''}Perubahan dicatat di catatan perubahan lokal.`)
      if (!ok) return false
    }
    setValues(prev => ({ ...prev, [def.id]: value }))
    setChangeLog(prev => [{
      at: new Date().toISOString(), setting_id: def.id,
      old_value: values[def.id] ?? null, new_value: value, source,
    }, ...prev].slice(0, 100))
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

  const theme = String(values.theme ?? 'default')
  const hiddenCount = data.accounts.filter(
    a => a.rak === rak && visibility[a.account_id] === false).length

  return (
    <div className={`app theme-${theme} rak-${rak}`}>
      <header className="bar">
        <div className="brand">Keuangan</div>
        <div className="seg" role="tablist" aria-label="Pemilih rak">
          <button className={rak === 'live' ? 'on-live' : 'off'}
            onClick={() => { setRak('live'); setView('ringkasan') }}>
            {rak === 'live' ? '● ' : ''}RAK LIVE</button>
          <button className={rak === 'uji_demo' ? 'on-demo' : 'off'}
            onClick={() => { setRak('uji_demo'); setView('ringkasan') }}>
            {rak === 'uji_demo' ? '● ' : ''}RAK UJI/DEMO</button>
        </div>
        <span className={`chip ${summary.hasStale ? 'warn' : 'ok'}`}>
          {summary.hasStale
            ? `⚠ Data mengandung data basi · snapshot ${fmtTime(data.metadata.generated_at)}`
            : `✓ Data segar · ${fmtTime(data.metadata.generated_at)}`}
        </span>
        <span className="chip">Data dummy · refresh simulasi {fmtTime(lastRefresh)}
          {simStep === 1
            ? ' · skenario data segar S1 diterapkan (angka berubah dari snapshot dasar)'
            : ' · snapshot dasar, belum refresh'}</span>
        <button className="ghost" onClick={doRefresh}>
          ↻ Refresh simulasi</button>
      </header>

      <nav className="tabs" aria-label="Navigasi">
        {([['ringkasan', 'Ringkasan'], ['target', 'Target/Catatan'],
          ['investasi', 'Investasi'], ['pengaturan', 'Pengaturan']] as [View, string][])
          .map(([v, label]) => (
            <button key={v} className={view === v ? 'tab on' : 'tab'}
              onClick={() => setView(v)}>{label}</button>
          ))}
      </nav>

      <main className="wrap">
        {rak === 'uji_demo' && view === 'ringkasan' && (
          <div className="demo-band">⚠ RAK UJI/DEMO — BUKAN UANG ASLI ·
            TIDAK MASUK TOTAL LIVE</div>
        )}
        {view === 'ringkasan' && (
          <Ringkasan data={data} summary={summary} fx={fx} patokan={patokan}
            hiddenCount={hiddenCount}
            cardOrder={(values.card_order as string[]) ?? []}
            onOpenAccount={id => { setSelectedAccount(id); setView('akun') }} />
        )}
        {view === 'akun' && selectedAccount && (
          <DetailAkun data={data} accountId={selectedAccount} fx={fx} patokan={patokan}
            clock={clock} staleMin={staleMin}
            onBack={() => setView('ringkasan')} />
        )}
        {view === 'target' && (
          <TargetCatatan targets={targets} setTargets={setTargets}
            liveEquityIdr={liveSummary.equity} />
        )}
        {view === 'investasi' && <Investasi />}
        {view === 'pengaturan' && (
          <Pengaturan values={values} setSetting={setSetting}
            resetAll={resetAll} changeLog={changeLog} fx={fx} />
        )}
        <footer className="foot">
          Prototipe Gelombang 2 · dataset dummy v3 kukiza ({data.metadata.dataset_id}) ·
          snapshot {fmtTime(data.metadata.generated_at)}
          {simStep === 1 ? ' (skenario data segar S1)' : ''} ·
          tanpa data asli, tanpa kredensial,
          tanpa panggilan jaringan keuangan, tanpa eksekusi uang.
        </footer>
      </main>
    </div>
  )
}

function Ringkasan(props: {
  data: Dataset
  summary: ReturnType<typeof rakSummary>
  fx: ReturnType<typeof fxEffective>
  patokan: Currency; hiddenCount: number; cardOrder: string[]
  onOpenAccount: (id: string) => void
}) {
  const { data, summary: s, fx, patokan } = props
  const rakLabel = s.rak === 'live' ? 'Rak Live (uang asli)' : 'Rak Uji/Demo'
  const audit = auditChain(s.accounts, patokan, fx)
  const sections: Record<string, ReactElement> = {
    ringkasan_rak: (
      <section key="ringkasan_rak" className="hero">
        <div className="kicker">Total equity — {rakLabel} · patokan {patokan}</div>
        <div className="big">{fmtMoney(s.equity, patokan)}</div>
        <div className="audit">
          Audit: {audit}
          {' · '}kurs {fx.rate == null
            ? 'tidak tersedia'
            : `1 USD = Rp${fmtNum(fx.rate)} (${fx.mode === 'manual'
              ? `timpa manual, aktif sejak ${fx.activeSince?.slice(0, 10)}`
              : fx.mode === 'cached'
                ? `cache basi, tanggal kurs ${fx.rateDate}`
                : `simulasi dummy, tanggal kurs ${fx.rateDate}`})`}
          {' · '}rak lain tidak termasuk total ini; kedua rak tidak pernah dijumlah.
        </div>
        {!fx.complete && (
          <p className="alert">✕ Total tidak lengkap — kurs tidak tersedia
            (bukan Rp0). Isi timpa manual di Pengaturan.</p>)}
        {fx.stale && fx.complete && (
          <p className="alert">⚠ Kurs basi · tanggal kurs {fx.rateDate}
            {' '}(lebih dari 4 hari kalender).</p>)}
        {fx.manualOld && (
          <p className="alert">⚠ Timpa manual aktif sejak
            {' '}{fx.activeSince?.slice(0, 10)} (lebih dari 7 hari).</p>)}
        {s.hasStale && (
          <p className="alert">⚠ Total mengandung data basi — subtotal basi
            {' '}{fmtMoney(s.staleEquity, patokan)} ditampilkan terpisah.
            Akun basi tetap masuk total berlabel.</p>)}
        {props.hiddenCount > 0 && (
          <p className="mut">ℹ {props.hiddenCount} akun rak ini disembunyikan
            lewat Pengaturan dan tidak masuk total di atas.</p>)}
        <div className="grid g4">
          <Kpi label="P/L terealisasi hari ini" value={fmtMoney(s.realizedToday, patokan, true)}
            sub="deal tutup tgl Asia/Tokyo, incl. swap/komisi" tone={tone(s.realizedToday)} />
          <Kpi label="P/L floating saat ini" value={fmtMoney(s.floating, patokan, true)}
            sub="posisi terbuka, murni selisih harga; terpisah dari terealisasi"
            tone={tone(s.floating)} />
          <Kpi label="Margin / margin bebas"
            value={fmtMoney(s.margin, patokan)}
            sub={`bebas ${fmtMoney(s.freeMargin, patokan)} · pending tidak masuk margin`} />
          <Kpi label="Risiko terbuka (SL)" value={fmtMoney(s.risk, patokan)}
            sub={s.riskUncounted > 0
              ? `dari jarak ke SL (tick) + ⚠ ${s.riskUncounted} tidak terhitung (tanpa SL, bukan nol)`
              : 'dari jarak ke SL (tick)'} />
        </div>
        <div className="card total-hari">
          <span className="kicker">Total hari ini (gabungan berlabel:
            terealisasi + floating)</span>
          <div className={`num ${tone(s.totalToday)}`}>
            {fmtMoney(s.totalToday, patokan, true)}</div>
          <div className="mut">= terealisasi {fmtMoney(s.realizedToday, patokan, true)}
            {' + '}floating {fmtMoney(s.floating, patokan, true)}.
            Dua komponen di atas tetap tampil terpisah; floating murni
            selisih harga, terealisasi termasuk swap/komisi.</div>
        </div>
      </section>
    ),
    akun: (
      <section key="akun">
        <h2>Akun {rakLabel}</h2>
        <div className="grid g2">
          {s.accounts.map(a => (
            <button key={a.account.account_id} className="card account"
              onClick={() => props.onOpenAccount(a.account.account_id)}>
              <h3>{a.account.display_name} — {eaLabel(data, a.account.account_id)}
                {' · '}{a.account.currency}
                {a.isEmpty && <span className="chip">○ akun kosong</span>}
                {a.stale && <span className="chip warn">⚠ data basi ·
                  {' '}{ageLabel(a.dataAgeMinutes)}</span>}</h3>
              <div className="num">{fmtNum(a.equity)} {a.account.currency}</div>
              <div className="mut">
                = {fmtMoney(convert(a.equity, a.account.currency, patokan, fx.rate), patokan)}
                {' · '}floating {fmtMoney(a.floating, a.account.currency, true)}
                {' · '}terealisasi {fmtMoney(a.realizedToday, a.account.currency, true)}
                {' · '}margin bebas {fmtNum(a.freeMargin)} {a.account.currency}
                {a.marginLevel != null && ` · level ${fmtNum(a.marginLevel, 2)}%`}
              </div>
              <div className="mut">Data terakhir {fmtTime(a.account.last_data_at)}
                {' · '}{ageLabel(a.dataAgeMinutes)}
                {' · '}{a.positionCount} posisi terbuka
                {a.isEmpty && ' · ○ akun kosong (balance 0, tanpa posisi, level —)'}
                {a.riskUncounted > 0 && ` · ⚠ ${a.riskUncounted} posisi tanpa SL`}
              </div>
            </button>
          ))}
          {s.rak === 'uji_demo' && (
            <div className="card">
              <h3>Terminal analis shadow · 6 bot</h3>
              <div className="num">tanpa akun uang</div>
              <div className="mut">account_id null eksplisit — nilai kosong,
                bukan nol menyamar · tidak masuk total rak mana pun</div>
            </div>
          )}
        </div>
      </section>
    ),
    kesehatan: <Kesehatan key="kesehatan" data={data} rak={s.rak} />,
    pending: (
      <section key="pending">
        <h2>Order pending — tampil terpisah</h2>
        {data.pending_orders
          .filter(o => s.accounts.some(a => a.account.account_id === o.account_id))
          .map(o => {
            const acc = data.accounts.find(a => a.account_id === o.account_id)!
            return (
              <div key={o.order_id} className="card">
                <strong>{o.symbol} {o.type}</strong> · {acc.display_name}
                {' · '}planned margin {fmtNum(o.planned_margin)} {acc.currency}
                {' = '}{fmtMoney(convert(o.planned_margin, acc.currency, patokan, fx.rate), patokan)}
                <div className="mut">Tidak masuk margin terpakai dan tidak
                  mengurangi margin bebas (keputusan Paint). Harga pemicu
                  {' '}{o.trigger_price} · SL {o.sl ?? '⚠ tanpa SL'} ·
                  TP {o.tp ?? '—'} · lot {o.volume_lot} ·
                  kedaluwarsa {o.expires_at.slice(0, 10)}</div>
              </div>
            )
          })}
        {data.pending_orders.every(
          o => !s.accounts.some(a => a.account.account_id === o.account_id)) && (
          <p className="mut">Tidak ada order pending di rak ini.</p>)}
      </section>
    ),
    investasi: (
      <section key="investasi" className="card">
        <h2>Investasi</h2>
        <p className="mut">Placeholder kosong — belum ada holding/watchlist
          di prototipe, tidak masuk total trading.</p>
      </section>
    ),
  }
  const order = props.cardOrder.filter(id => sections[id])
  const rest = Object.keys(sections).filter(id => !order.includes(id))
  return <>{[...order, ...rest].map(id => sections[id])}</>
}

const tone = (v: number | null) => (v == null || v === 0 ? '' : v > 0 ? 'pos' : 'neg')

function Kpi(props: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <div className="card">
      <div className="kicker">{props.label}</div>
      <div className={`num ${props.tone ?? ''}`}>{props.value}</div>
      <div className="mut">{props.sub}</div>
    </div>
  )
}

function Kesehatan({ data, rak }: { data: Dataset; rak: Rak }) {
  const accountIds = new Set(data.accounts.filter(a => a.rak === rak).map(a => a.account_id))
  const terminals = data.terminals.filter(t =>
    t.account_id != null ? accountIds.has(t.account_id) : rak === 'uji_demo')
  return (
    <section>
      <h2>Kesehatan EA &amp; terminal</h2>
      <div className="grid g2">
        {terminals.map(t => (
          <div key={t.terminal_id} className="card">
            <h3>{t.label}</h3>
            <div>
              <span className={`chip ${t.connected ? 'ok' : 'bad'}`}>
                {t.connected ? '✓ terminal terhubung' : '✕ terminal terputus'}</span>{' '}
              <span className={`chip ${t.algo_trading ? 'ok' : 'warn'}`}>
                {t.algo_trading ? '✓ Algo aktif' : '⚠ Algo Trading mati'}</span>
            </div>
            <ul className="ea-list">
              {data.eas.filter(e => e.terminal_id === t.terminal_id).map(e => (
                <li key={e.ea_id}>
                  {!t.algo_trading ? (
                    <span className="chip warn">⚠ EA tidak berjalan —
                      Algo Trading mati di terminal ini</span>
                  ) : !t.connected ? (
                    <span className="chip bad">✕ status EA tidak diketahui —
                      terminal terputus</span>
                  ) : (
                    <span className="chip ok">{e.status.icon} {e.status.label}</span>
                  )}
                  {' '}{e.name} · magic {e.magic} · heartbeat {fmtTime(e.last_heartbeat_at)}
                </li>
              ))}
            </ul>
            <div className="mut">Data terakhir {fmtTime(t.last_data_at)}
              {t.last_error && ` · error: ${t.last_error}`}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

function DetailAkun(props: {
  data: Dataset
  accountId: string; fx: ReturnType<typeof fxEffective>
  patokan: Currency; clock: string; staleMin: number; onBack: () => void
}) {
  const { data } = props
  const account = data.accounts.find(a => a.account_id === props.accountId)!
  const s = accountSummary(data, account, props.clock, props.staleMin)
  const cur = account.currency
  const positions = data.positions.filter(p => p.account_id === account.account_id)
  const pendings = data.pending_orders.filter(o => o.account_id === account.account_id)
  const deals = data.closed_deals.filter(d => d.account_id === account.account_id)
  return (
    <section>
      <button className="ghost" onClick={props.onBack}>← Kembali</button>
      <h2>{account.display_name} — {eaLabel(data, account.account_id)} · {cur}
        {s.isEmpty && <span className="chip">○ akun kosong</span>}
        {s.stale && <span className="chip warn">⚠ data basi ·
          {' '}{ageLabel(s.dataAgeMinutes)}</span>}</h2>
      <p className="mut">{account.rak === 'live'
        ? 'RAK LIVE — UANG ASLI' : '⚠ RAK UJI/DEMO — BUKAN UANG ASLI'}
        {' · '}data terakhir {fmtTime(account.last_data_at)}
        {' · '}{ageLabel(s.dataAgeMinutes)}
        {s.isEmpty && ' · ○ akun kosong (balance 0, tanpa posisi)'}</p>
      <p className="audit">Audit: {auditChain([s], props.patokan, props.fx)}
        {' · '}patokan {props.patokan}</p>
      <div className="grid g4">
        <Kpi label="Equity" value={`${fmtNum(s.equity)} ${cur}`}
          sub={`= ${fmtMoney(convert(s.equity, cur, props.patokan, props.fx.rate), props.patokan)}`} />
        <Kpi label="Balance" value={`${fmtNum(account.balance)} ${cur}`}
          sub={`floating ${fmtMoney(s.floating, cur, true)} · swap ${fmtMoney(s.swap, cur, true)} · floating bersih ${fmtMoney(s.floatingBersih, cur, true)}`} />
        <Kpi label="Margin" value={`${fmtNum(s.margin)} ${cur}`}
          sub={s.marginLevel != null
            ? `level ${fmtNum(s.marginLevel, 2)}% · pending tidak masuk margin`
            : 'level — (tidak ada margin terpakai) · pending tidak masuk margin'} />
        <Kpi label="Margin bebas" value={`${fmtNum(s.freeMargin)} ${cur}`}
          sub={`risiko SL ${fmtNum(s.risk)} ${cur}${s.riskUncounted
            ? ` + ⚠ ${s.riskUncounted} tidak terhitung` : ''}`} />
      </div>

      <h3>Posisi terbuka</h3>
      <div className="table-wrap"><table>
        <thead><tr><th>Simbol</th><th>Arah</th><th className="r">Lot</th>
          <th className="r">Harga buka</th><th className="r">Harga kini</th>
          <th>SL / TP</th><th className="r">Floating</th><th className="r">Swap</th></tr></thead>
        <tbody>
          {positions.map(p => (
            <tr key={p.position_id}>
              <td>{p.symbol}</td><td>{p.side}</td>
              <td className="r">{p.volume_lot}</td>
              <td className="r">{p.open_price}</td>
              <td className="r">{p.current_price}</td>
              <td>{p.sl ?? '⚠ tanpa SL (tidak terhitung)'} / {p.tp ?? '—'}</td>
              <td className={`r ${tone(p.floating_pl)}`}>
                {fmtMoney(p.floating_pl, cur, true)}</td>
              <td className="r">{fmtMoney(p.swap, cur, true)}</td>
            </tr>
          ))}
          {positions.length === 0 && (
            <tr><td colSpan={8}>Tidak ada posisi terbuka.</td></tr>)}
        </tbody>
      </table></div>

      <h3>Order pending — terpisah dari margin</h3>
      {pendings.length === 0 && <p className="mut">Tidak ada order pending.</p>}
      {pendings.map(o => (
        <div key={o.order_id} className="card">
          {o.symbol} {o.type} · harga {o.trigger_price} · SL {o.sl ?? '⚠ tanpa SL'}
          {' · '}TP {o.tp ?? '—'} · lot {o.volume_lot} · planned margin
          {' '}{fmtNum(o.planned_margin)} {cur} · kedaluwarsa {o.expires_at.slice(0, 10)}
          <div className="mut">Pending tidak masuk margin terpakai dan tidak
            mengurangi margin bebas.</div>
        </div>
      ))}

      <h3>Deal tutup terakhir</h3>
      <div className="table-wrap"><table>
        <thead><tr><th>Simbol</th><th>Tutup (JST)</th><th className="r">Profit</th>
          <th className="r">Swap</th><th className="r">Komisi</th>
          <th className="r">Bersih</th><th>Hari ini?</th></tr></thead>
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
                ? '✓ ya' : '— bukan'}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="mut">Terealisasi hari ini (Asia/Tokyo, incl. swap/komisi):
        {' '}{fmtMoney(s.realizedToday, cur, true)}. Deposit/withdraw bukan P/L.
        IDR tanpa desimal; pembulatan hanya tampilan.</p>
    </section>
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
    <section>
      <h2>Target / catatan (lokal per perangkat)</h2>
      {props.targets.map(t => {
        const pct = props.liveEquityIdr != null
          ? props.liveEquityIdr / t.target_value_idr * 100 : null
        return (
          <div key={t.target_id} className="card">
            <strong>{t.note}</strong>
            <div>Target equity Rak Live {fmtMoney(t.target_value_idr, 'IDR')}
              {' '}pada {t.target_date}
              {pct != null && ` · capaian dummy saat ini ${fmtNum(pct, 1)}%`
                + ` (${fmtMoney(props.liveEquityIdr, 'IDR')})`}</div>
            <div className="row">
              <button className="ghost" onClick={() => {
                setEditId(t.target_id)
                setForm({ note: t.note, value: String(t.target_value_idr), date: t.target_date })
              }}>Ubah</button>
              <button className="ghost" onClick={() => {
                if (window.confirm('Hapus target/catatan ini?')) {
                  props.setTargets(props.targets.filter(x => x.target_id !== t.target_id))
                }
              }}>Hapus</button>
            </div>
          </div>
        )
      })}
      <div className="card">
        <h3>{editId ? 'Ubah target/catatan' : 'Tambah target/catatan'}</h3>
        <label>Catatan <input value={form.note}
          onChange={e => setForm({ ...form, note: e.target.value })} /></label>
        <label>Nilai target (Rp) <input inputMode="numeric" value={form.value}
          onChange={e => setForm({ ...form, value: e.target.value })} /></label>
        <label>Tanggal target <input type="date" value={form.date}
          onChange={e => setForm({ ...form, date: e.target.value })} /></label>
        <button className="primary" onClick={save}>
          {editId ? 'Simpan perubahan' : 'Tambah'}</button>
      </div>
    </section>
  )
}

function Investasi() {
  return (
    <section className="card">
      <h2>Investasi — placeholder kosong</h2>
      <p>Belum ada holding/watchlist di prototipe. Modul ini tidak masuk
        total trading Rak Live maupun Rak Uji/Demo.</p>
    </section>
  )
}

const STATUS_LABEL: Record<string, string> = {
  berfungsi: 'BERFUNGSI',
  tersimpan: 'TERSIMPAN — BELUM BERAKSI',
  rancangan: 'RANCANGAN — BELUM TERSAMBUNG',
}

function Pengaturan(props: {
  values: SettingValues
  setSetting: (def: SettingDef, value: unknown) => boolean
  resetAll: () => void
  changeLog: ChangeLogEntry[]
  fx: ReturnType<typeof fxEffective>
}) {
  const groups = [...new Set(SETTINGS_REGISTRY.map(d => d.group))]
  return (
    <section>
      <h2>Pengaturan</h2>
      <p className="mut">Registry terpusat: halaman ini dibangkitkan dari
        definisi setting. Nilai lokal per perangkat; tidak ada kredensial,
        tidak ada kontrol eksekusi uang.</p>
      {groups.map(group => (
        <div key={group}>
          <h3>{group}</h3>
          {SETTINGS_REGISTRY.filter(d => d.group === group).map(def => (
            <div key={def.id} className="card setting">
              <div className="setting-head">
                <strong>{def.label}</strong>
                <span className={`chip ${def.status === 'berfungsi' ? 'ok'
                  : def.status === 'rancangan' ? 'bad' : 'warn'}`}>
                  {STATUS_LABEL[def.status]}</span>
              </div>
              <div className="mut">{def.desc}</div>
              <SettingControl def={def} value={props.values[def.id]}
                onChange={v => props.setSetting(def, v)} fx={props.fx} />
            </div>
          ))}
        </div>
      ))}
      <button className="primary" onClick={props.resetAll}>
        Reset semua ke bawaan aman</button>
      <h3>Catatan perubahan lokal</h3>
      {props.changeLog.length === 0 && <p className="mut">Belum ada perubahan.</p>}
      <ul className="log">
        {props.changeLog.slice(0, 20).map((e, i) => (
          <li key={i}>{e.at.slice(0, 19).replace('T', ' ')} · {e.setting_id}:
            {' '}{JSON.stringify(e.old_value)} → {JSON.stringify(e.new_value)}
            {' '}({e.source})</li>
        ))}
      </ul>
    </section>
  )
}

function SettingControl(props: {
  def: SettingDef; value: unknown
  onChange: (v: unknown) => boolean
  fx: ReturnType<typeof fxEffective>
}) {
  const { def, value } = props
  const [draft, setDraft] = useState('')
  if (def.type === 'enum') {
    return (
      <select value={String(value ?? '')}
        onChange={e => props.onChange(e.target.value)}>
        {def.options!.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    )
  }
  if (def.type === 'number') {
    return (
      <span className="row">
        <input inputMode="numeric" placeholder={value == null ? '(kosong)' : String(value)}
          value={draft} onChange={e => setDraft(e.target.value)} />
        <span className="mut">{def.unit}</span>
        <button className="ghost" onClick={() => {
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
        <input inputMode="numeric" placeholder="kurs manual, kosong = simulasi"
          value={draft} onChange={e => setDraft(e.target.value)} />
        <button className="ghost" onClick={() => {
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
      <span className="row wrap-row">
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
          <li key={id}>{CARD_SECTIONS[id] ?? id}
            <button className="ghost" onClick={() => move(i, -1)}>↑</button>
            <button className="ghost" onClick={() => move(i, 1)}>↓</button>
          </li>
        ))}
      </ol>
    )
  }
  if (def.type === 'ea-risk') {
    const risks = (value as Record<string, number>) ?? {}
    return (
      <EaRiskControl risks={risks} onChange={props.onChange} />
    )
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
      <span className="row wrap-row">
        <select value={eaId} onChange={e => setEaId(e.target.value)}>
          {ds.eas.map(e => (
            <option key={e.ea_id} value={e.ea_id}>
              {e.name} · {e.account_id ?? 'shadow (tanpa akun)'}
            </option>
          ))}
        </select>
        <input inputMode="decimal" placeholder="risk % (rancangan)"
          value={draft} onChange={e => setDraft(e.target.value)} />
        <button className="ghost" onClick={() => {
          const v = Number(draft)
          if (!(v >= 0 && v <= 100)) { alert('Risk harus 0–100%.'); return }
          if (props.onChange({ ...props.risks, [eaId]: v })) setDraft('')
        }}>Simpan rancangan</button>
      </span>
      <span className="mut">Tersimpan lokal sebagai rancangan saja:
        {' '}{Object.entries(props.risks).length === 0
          ? 'belum ada nilai.'
          : Object.entries(props.risks)
            .map(([k, v]) => `${k} = ${v}%`).join(', ')}
        {' '}Tidak tersambung ke EA, tidak mengeksekusi uang.</span>
    </span>
  )
}
