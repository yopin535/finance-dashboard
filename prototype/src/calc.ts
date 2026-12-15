// Inti hitungan murni prototipe Gelombang 2.
// Aturan terkunci: rak Live dan Uji/Demo tidak pernah dijumlah bersama;
// USC dikonversi 100 USC = 1 USD sebelum ke IDR; floating_pl murni
// selisih harga, swap terpisah (floating bersih = floating + swap);
// pending tidak masuk margin/equity/P/L; posisi tanpa SL = risiko
// tidak terhitung, bukan nol.

export type Rak = 'live' | 'uji_demo'
export type Currency = 'USC' | 'USD' | 'IDR'

export interface Account {
  account_id: string; display_name: string; masked_label: string
  rak: Rak; currency: Currency; balance: number; margin: number
  terminal_id: string; visible: boolean; last_data_at: string
  status: { code: string; icon: string; label: string }
}
export interface Position {
  position_id: string; ticket_dummy: number; account_id: string
  symbol: string; side: string; volume_lot: number
  open_price: number; current_price: number
  sl: number | null; tp: number | null; swap: number
  floating_pl: number; margin_used: number; magic: number
  tick_size: number; tick_value: number; opened_at: string
}
export interface PendingOrder {
  order_id: string; ticket_dummy: number; account_id: string
  symbol: string; type: string; volume_lot: number
  trigger_price: number; current_price: number
  sl: number | null; tp: number | null; planned_margin: number
  status: string; magic: number; created_at: string; expires_at: string
}
export interface ClosedDeal {
  deal_id: string; account_id: string; symbol: string; side: string
  volume_lot: number; opened_at: string; closed_at: string
  profit: number; swap: number; commission: number
  realized_pl_net: number; magic: number
}
export interface Dataset {
  metadata: { dataset_id: string; is_dummy: boolean; generated_at: string
    timezone: string; business_date: string; base_currency: string }
  fx_rates: Array<{
    pair: string
    simulated_auto: { rate: number; as_of: string; rate_date: string } | null
    cached_rate: { rate: number; rate_date: string } | null
    manual_override: { rate: number; set_at: string } | null
    effective: { rate: number; mode: string; rate_date: string
      as_of?: string; is_stale?: boolean } | null
  }>
  terminals: Array<{ terminal_id: string; label: string
    account_id: string | null; connected: boolean; algo_trading: boolean
    last_error: string | null; last_data_at: string
    status: { code: string; icon: string; label: string } }>
  accounts: Account[]
  eas: Array<{ ea_id: string; name: string; magic: number
    account_id: string | null; terminal_id: string; installed: boolean
    status: { code: string; icon: string; label: string }
    last_heartbeat_at: string; last_error: string | null }>
  positions: Position[]
  pending_orders: PendingOrder[]
  closed_deals: ClosedDeal[]
  targets_notes: Array<{ target_id: string; scope_rak: string
    metric: string; target_value_idr: number; target_date: string
    note: string; storage: string }>
  investment_placeholder: { status: string; items: unknown[]
    total_idr: number | null; label: string
    included_in_trading_totals: boolean }
}

export function toUsd(amount: number, from: Currency, rate: number | null): number | null {
  if (from === 'USD') return amount
  if (from === 'USC') return amount / 100
  if (rate == null || rate === 0) return null
  return amount / rate
}

export function convert(amount: number, from: Currency, to: Currency,
  rate: number | null): number | null {
  const usd = toUsd(amount, from, rate)
  if (usd == null) return null
  if (to === 'USD') return usd
  if (to === 'USC') return usd * 100
  if (rate == null || rate === 0) return null
  return usd * rate
}

export function dateInTokyo(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(iso))
}

export interface AccountSummary {
  account: Account
  floating: number; swap: number; floatingBersih: number
  equity: number; margin: number; freeMargin: number
  marginLevel: number | null
  realizedToday: number
  // Gabungan berlabel terealisasi hari ini + floating saat ini.
  totalToday: number
  isEmpty: boolean
  risk: number; riskUncounted: number
  pendingPlannedMargin: number; pendingCount: number
  positionCount: number
  stale: boolean; dataAgeMinutes: number
}

export function accountSummary(ds: Dataset, account: Account,
  snapshotIso: string, staleThresholdMinutes: number): AccountSummary {
  const pos = ds.positions.filter(p => p.account_id === account.account_id)
  const floating = pos.reduce((s, p) => s + p.floating_pl, 0)
  const swap = pos.reduce((s, p) => s + p.swap, 0)
  const floatingBersih = floating + swap
  const equity = account.balance + floatingBersih
  const realizedToday = ds.closed_deals
    .filter(d => d.account_id === account.account_id
      && dateInTokyo(d.closed_at) === ds.metadata.business_date)
    .reduce((s, d) => s + d.realized_pl_net, 0)
  let risk = 0; let riskUncounted = 0
  for (const p of pos) {
    if (p.sl == null) { riskUncounted += 1; continue }
    risk += Math.round(Math.abs(p.current_price - p.sl) / p.tick_size * p.tick_value * p.volume_lot * 1e6) / 1e6
  }
  const pend = ds.pending_orders.filter(o => o.account_id === account.account_id)
  const ageMin = (Date.parse(snapshotIso) - Date.parse(account.last_data_at)) / 60000
  return {
    account, floating, swap, floatingBersih, equity,
    margin: account.margin, freeMargin: equity - account.margin,
    marginLevel: account.margin > 0 ? equity / account.margin * 100 : null,
    realizedToday, totalToday: realizedToday + floating,
    isEmpty: account.balance === 0 && pos.length === 0,
    risk, riskUncounted,
    pendingPlannedMargin: pend.reduce((s, o) => s + o.planned_margin, 0),
    pendingCount: pend.length, positionCount: pos.length,
    stale: ageMin > staleThresholdMinutes, dataAgeMinutes: ageMin,
  }
}

export interface FxEffective {
  rate: number | null; mode: string; rateDate: string | null
  activeSince: string | null; stale: boolean; manualOld: boolean
  complete: boolean
}

export function fxEffective(ds: Dataset,
  manual: { rate: number; active_since: string } | null): FxEffective {
  const fx = ds.fx_rates[0]
  const business = ds.metadata.business_date
  const dayDiff = (a: string, b: string) =>
    Math.round((Date.parse(a) - Date.parse(b)) / 86400000)
  if (manual && manual.rate > 0) {
    return { rate: manual.rate, mode: 'manual', rateDate: null,
      activeSince: manual.active_since, stale: false,
      manualOld: dayDiff(business, manual.active_since.slice(0, 10)) > 7,
      complete: true }
  }
  if (fx?.effective) {
    return { rate: fx.effective.rate, mode: fx.effective.mode,
      rateDate: fx.effective.rate_date, activeSince: null,
      stale: dayDiff(business, fx.effective.rate_date) > 4,
      manualOld: false, complete: true }
  }
  if (fx?.cached_rate) {
    return { rate: fx.cached_rate.rate, mode: 'cached',
      rateDate: fx.cached_rate.rate_date, activeSince: null,
      stale: true, manualOld: false, complete: true }
  }
  return { rate: null, mode: 'tidak_tersedia', rateDate: null,
    activeSince: null, stale: false, manualOld: false, complete: false }
}

export interface RakSummary {
  rak: Rak
  accounts: AccountSummary[]
  // Total hanya dalam mata uang patokan; null = tidak lengkap (kurs hilang).
  equity: number | null; realizedToday: number | null
  floating: number | null; totalToday: number | null
  margin: number | null
  freeMargin: number | null; risk: number | null
  pendingPlanned: number | null
  riskUncounted: number
  staleEquity: number | null; hasStale: boolean
  complete: boolean
}

export function rakSummary(ds: Dataset, rak: Rak,
  visibility: Record<string, boolean>, patokan: Currency,
  fx: FxEffective, snapshotIso: string,
  staleThresholdMinutes: number): RakSummary {
  const accounts = ds.accounts
    .filter(a => a.rak === rak && visibility[a.account_id] !== false)
    .map(a => accountSummary(ds, a, snapshotIso, staleThresholdMinutes))
  const sum = (pick: (s: AccountSummary) => number,
    onlyStale = false): number | null => {
    let total = 0
    for (const s of accounts) {
      if (onlyStale && !s.stale) continue
      const v = convert(pick(s), s.account.currency, patokan, fx.rate)
      if (v == null) return null
      total += v
    }
    return total
  }
  return {
    rak, accounts,
    equity: sum(s => s.equity),
    realizedToday: sum(s => s.realizedToday),
    floating: sum(s => s.floating),
    totalToday: sum(s => s.totalToday),
    margin: sum(s => s.margin),
    freeMargin: sum(s => s.freeMargin),
    risk: sum(s => s.risk),
    pendingPlanned: sum(s => s.pendingPlannedMargin),
    riskUncounted: accounts.reduce((n, s) => n + s.riskUncounted, 0),
    staleEquity: sum(s => s.equity, true),
    hasStale: accounts.some(s => s.stale),
    complete: fx.complete,
  }
}
