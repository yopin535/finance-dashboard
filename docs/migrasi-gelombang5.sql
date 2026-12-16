-- =====================================================================
-- Gelombang 5 — Migrasi skema awal + kebijakan RLS per tabel (kukiza)
-- =====================================================================
-- Dasar : BRIEF-GELOMBANG5-FONDASI.md (Paint, #briefing
--         1582642822354571284, 2026-12-16 15:17 JST) dan rencana
--         produksi Gelombang 4 bagian kukiza (skema + RLS per tabel).
-- Target: proyek Supabase finance-dashboard (Free, Singapura) yang
--         sudah dibuat Paint. Berkas ini BELUM terpasang: kukiza tidak
--         punya akses langsung/kredensial proyek (kunci API dan kata
--         sandi database tidak pernah lewat Discord/Drive/repo/chat).
--         Pasang lewat jalur kredensial aman terpisah (SQL editor
--         dasbor Supabase oleh pemilik, atau migration runner dengan
--         kredensial di penyimpanan aman), lalu Itaking menjalankan
--         uji isolasi 36 kasus sebelum data apa pun masuk.
--
-- Aturan keras yang ditegakkan berkas ini:
--   * Semua tabel milik pengguna: owner_profile_id NOT NULL
--     DEFAULT auth.uid() + RLS aktif + kebijakan pemilik per operasi
--     (SELECT/INSERT/UPDATE/DELETE). Klien tidak dipercaya mengirim
--     owner_profile_id sebagai klaim; WITH CHECK menolak baris milik
--     profil lain, UPDATE tidak bisa memindahkan baris ke profil lain.
--   * Peran anon (belum masuk) tidak punya kebijakan apa pun.
--   * Admin TIDAK membaca data keuangan pengguna lain: tidak ada
--     kebijakan admin pada tabel keuangan/setting/audit/ringkasan.
--     Peran admin hanya tercatat di profile_roles untuk pengelolaan
--     akun/peran lewat jalur server teraudit.
--   * Rujukan antar-entitas memakai kunci asing gabungan
--     (owner_profile_id, <id rujukan>) sehingga posisi/pending/deal/
--     EA/terminal tidak bisa menunjuk akun/terminal profil lain
--     walaupun id-nya ditebak.
--   * Tidak ada kolom kata sandi/token broker/nomor akun asli.
--     sync_credentials hanya menyimpan hash dan hash tidak pernah
--     bisa dibaca klien (hak kolom dibatasi).
--   * Rak Live vs Uji/Demo tidak pernah dijumlah: skema tidak punya
--     total gabungan; turunan (equity, margin bebas, padanan IDR)
--     dihitung dari baris sumber, bukan disimpan sebagai kebenaran
--     kedua. Nilai kosong eksplisit NULL, bukan nol menyamar.
--   * Belum ada data asli; pengguna uji hanya akun buatan.
--
-- Pengecualian owner_profile_id (untuk pemeriksaan pendahuluan
-- Itaking): fx_reference_rates adalah referensi kurs bersama
-- hanya-baca, bukan milik profil. profiles.owner_profile_id adalah
-- kolom generated = id. security_log.owner_profile_id boleh NULL
-- untuk kejadian sebelum login (mis. masuk gagal).
--
-- Konfigurasi Auth yang wajib menyertai migrasi ini (dasbor, bukan
-- SQL): verifikasi email wajib sebelum sesi aktif (ISO-14), CAPTCHA
-- Turnstile aktif di pendaftaran, redirect URL verifikasi/reset.
-- =====================================================================

begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Fungsi bantu: updated_at otomatis
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- =====================================================================
-- 1. Identitas dan peran
-- =====================================================================

create table if not exists public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  owner_profile_id uuid generated always as (id) stored,
  display_name     text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
comment on table public.profiles is
  'Satu baris per pengguna terdaftar (= auth.users.id). Tanpa data keuangan.';

create table if not exists public.profile_roles (
  owner_profile_id uuid not null references public.profiles (id) on delete cascade,
  role             text not null check (role in ('user', 'admin')),
  granted_by       uuid references public.profiles (id) on delete set null,
  granted_at       timestamptz not null default now(),
  primary key (owner_profile_id, role)
);
comment on table public.profile_roles is
  'Peran terpisah dari profil agar pemberian admin teraudit. Pengguna biasa hanya membaca perannya sendiri; menulis hanya jalur server. Admin tidak membuka data keuangan siapa pun.';

-- Profil + peran user dibuat otomatis saat pendaftaran Auth.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, new.raw_user_meta_data ->> 'display_name')
  on conflict (id) do nothing;
  insert into public.profile_roles (owner_profile_id, role)
  values (new.id, 'user')
  on conflict (owner_profile_id, role) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =====================================================================
-- 2. Entitas keuangan milik profil
--    Semua: id uuid, owner_profile_id DEFAULT auth.uid(), unik
--    gabungan (owner_profile_id, id) untuk kunci asing satu pemilik.
-- =====================================================================

create table if not exists public.accounts (
  id               uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null default auth.uid()
                     references public.profiles (id) on delete cascade,
  display_name     text not null,
  masked_label     text,
  rak              text not null check (rak in ('live', 'uji_demo')),
  currency         text not null check (currency in ('IDR', 'USD', 'USC')),
  balance          numeric not null default 0,
  margin           numeric not null default 0 check (margin >= 0),
  terminal_id      uuid,
  visible          boolean not null default true,
  last_data_at     timestamptz,
  status_code      text not null default 'active'
                     check (status_code in ('active', 'empty', 'inactive')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (owner_profile_id, id)
);
comment on table public.accounts is
  'Akun per rak (live | uji_demo), tidak pernah dijumlah antar rak. USC wajib berlabel di UI; 100 USC = 1 USD sebelum ke IDR. margin hanya dari posisi terbuka.';

create table if not exists public.terminals (
  id               uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null default auth.uid()
                     references public.profiles (id) on delete cascade,
  label            text not null,
  account_id       uuid,
  connected        boolean not null default false,
  algo_trading     boolean not null default false,
  last_error       text,
  last_data_at     timestamptz,
  status_code      text not null default 'unknown'
                     check (status_code in ('connected', 'disconnected', 'stale', 'unknown')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (owner_profile_id, id),
  foreign key (owner_profile_id, account_id)
    references public.accounts (owner_profile_id, id) on delete set null
);
comment on table public.terminals is
  'account_id NULL sah untuk terminal analis shadow; tetap wajib punya pemilik.';

-- Rujukan accounts -> terminals ditambah sesudah terminals ada.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'accounts_terminal_same_owner_fk'
  ) then
    alter table public.accounts
      add constraint accounts_terminal_same_owner_fk
      foreign key (owner_profile_id, terminal_id)
      references public.terminals (owner_profile_id, id) on delete set null;
  end if;
end;
$$;

create table if not exists public.eas (
  id                uuid primary key default gen_random_uuid(),
  owner_profile_id  uuid not null default auth.uid()
                      references public.profiles (id) on delete cascade,
  name              text not null,
  magic             bigint,
  account_id        uuid,
  terminal_id       uuid,
  installed         boolean not null default false,
  status_code       text not null default 'unknown'
                      check (status_code in ('running', 'stopped', 'analyzing', 'unknown', 'not_applicable')),
  last_heartbeat_at timestamptz,
  last_error        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (owner_profile_id, id),
  foreign key (owner_profile_id, account_id)
    references public.accounts (owner_profile_id, id) on delete set null,
  foreign key (owner_profile_id, terminal_id)
    references public.terminals (owner_profile_id, id) on delete set null
);
comment on table public.eas is
  'account_id NULL untuk bot shadow. Kontrol EA tetap rancangan berlabel: tidak ada kolom perintah eksekusi uang.';

create table if not exists public.positions (
  id               uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null default auth.uid()
                     references public.profiles (id) on delete cascade,
  account_id       uuid not null,
  symbol           text not null,
  side             text not null check (side in ('buy', 'sell')),
  volume_lot       numeric not null check (volume_lot > 0),
  open_price       numeric not null check (open_price > 0),
  current_price    numeric not null check (current_price > 0),
  sl               numeric check (sl is null or sl > 0),
  tp               numeric check (tp is null or tp > 0),
  swap             numeric not null default 0,
  floating_pl      numeric not null default 0,
  margin_used      numeric not null default 0 check (margin_used >= 0),
  magic            bigint,
  tick_size        numeric check (tick_size is null or tick_size > 0),
  tick_value       numeric check (tick_value is null or tick_value > 0),
  tick_value_unit  text,
  opened_at        timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (owner_profile_id, id),
  foreign key (owner_profile_id, account_id)
    references public.accounts (owner_profile_id, id) on delete cascade
);
comment on table public.positions is
  'Posisi terbuka. sl NULL sah = risiko tidak terhitung (bukan nol). Definisi swap di floating_pl menunggu keputusan Paint; swap disimpan terpisah.';

create table if not exists public.pending_orders (
  id               uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null default auth.uid()
                     references public.profiles (id) on delete cascade,
  account_id       uuid not null,
  symbol           text not null,
  type             text not null
                     check (type in ('buy_limit', 'sell_limit', 'buy_stop', 'sell_stop')),
  volume_lot       numeric not null check (volume_lot > 0),
  trigger_price    numeric not null check (trigger_price > 0),
  current_price    numeric check (current_price is null or current_price > 0),
  sl               numeric check (sl is null or sl > 0),
  tp               numeric check (tp is null or tp > 0),
  planned_margin   numeric not null default 0 check (planned_margin >= 0),
  status           text not null default 'pending' check (status = 'pending'),
  magic            bigint,
  expires_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (owner_profile_id, id),
  foreign key (owner_profile_id, account_id)
    references public.accounts (owner_profile_id, id) on delete cascade
);
comment on table public.pending_orders is
  'Pending tidak masuk margin/equity/P-L dan tidak mengurangi margin bebas.';

create table if not exists public.closed_deals (
  id               uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null default auth.uid()
                     references public.profiles (id) on delete cascade,
  account_id       uuid not null,
  symbol           text not null,
  side             text not null check (side in ('buy', 'sell')),
  volume_lot       numeric not null check (volume_lot > 0),
  opened_at        timestamptz,
  closed_at        timestamptz not null,
  profit           numeric not null default 0,
  swap             numeric not null default 0,
  commission       numeric not null default 0,
  realized_pl_net  numeric generated always as (profit + swap + commission) stored,
  magic            bigint,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (owner_profile_id, id),
  foreign key (owner_profile_id, account_id)
    references public.accounts (owner_profile_id, id) on delete cascade
);
comment on table public.closed_deals is
  'realized_pl_net = profit + swap + commission (generated, tidak disimpan bebas). Deposit/withdraw bukan P/L dan tidak dicampur ke deal. Tanggal bisnis P/L memakai Asia/Tokyo di lapisan hitung.';

create table if not exists public.targets_notes (
  id                  uuid primary key default gen_random_uuid(),
  owner_profile_id    uuid not null default auth.uid()
                        references public.profiles (id) on delete cascade,
  scope_rak           text not null check (scope_rak in ('live', 'uji_demo')),
  metric              text not null,
  target_value_idr    numeric,
  target_date         date,
  note                text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (owner_profile_id, id)
);
comment on table public.targets_notes is
  'Satu target = satu rak; tidak ada target gabungan dua rak.';

-- =====================================================================
-- 3. Setting dan audit per profil (kontrak Saori Gelombang 5)
-- =====================================================================

create table if not exists public.profile_settings (
  owner_profile_id uuid not null default auth.uid()
                     references public.profiles (id) on delete cascade,
  setting_id       text not null,
  value            jsonb,
  version          integer not null default 1 check (version >= 1),
  updated_by       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (owner_profile_id, setting_id)
);
comment on table public.profile_settings is
  'Nilai setting per profil; definisi tetap di registry kode. Pengguna baru tanpa baris = bawaan aman registry (kosong berpanduan, tanpa contoh dummy). Konflik: perubahan terakhir menang, versi selalu di atas versi server, penimpaan tercatat di setting_audit_log. Klien tidak mengirim owner_profile_id.';

create table if not exists public.setting_audit_log (
  id               uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null default auth.uid()
                     references public.profiles (id) on delete cascade,
  setting_id       text not null,
  old_value        jsonb,
  new_value        jsonb,
  rak              text check (rak is null or rak in ('live', 'uji_demo')),
  changed_by       uuid not null default auth.uid(),
  changed_at       timestamptz not null default now(),
  unique (owner_profile_id, id)
);
comment on table public.setting_audit_log is
  'Hanya-tambah (append-only) bagi pengguna: setting ber-audit dan setiap penimpaan konflik wajib tercatat lama -> baru.';

create table if not exists public.fx_manual_overrides (
  id               uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null default auth.uid()
                     references public.profiles (id) on delete cascade,
  pair             text not null default 'USDIDR',
  rate             numeric not null check (rate > 0),
  set_at           timestamptz not null default now(),
  active_since     timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (owner_profile_id, id),
  unique (owner_profile_id, pair)
);
comment on table public.fx_manual_overrides is
  'Kurs manual milik profil: selalu menang untuk profil itu, berlabel active_since, peringatan bila aktif > 7 hari.';

-- =====================================================================
-- 4. Referensi bersama (bukan milik profil)
-- =====================================================================

create table if not exists public.fx_reference_rates (
  pair       text not null,
  rate       numeric not null check (rate > 0),
  rate_date  date not null,
  as_of      timestamptz not null default now(),
  source     text,
  primary key (pair, rate_date)
);
comment on table public.fx_reference_rates is
  'Kurs referensi bersama hanya-baca bagi pengguna masuk; ditulis hanya proses server. Urutan menang: manual profil > otomatis segar > cache lama berlabel basi; tidak ada sama sekali = efektif NULL, total IDR tidak lengkap (bukan 0).';

-- =====================================================================
-- 5. Sinkron ringkasan satu arah + log keamanan
-- =====================================================================

create table if not exists public.sync_credentials (
  id               uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null default auth.uid()
                     references public.profiles (id) on delete cascade,
  label            text not null,
  secret_hash      text not null,
  created_at       timestamptz not null default now(),
  last_used_at     timestamptz,
  revoked_at       timestamptz,
  unique (owner_profile_id, id)
);
comment on table public.sync_credentials is
  'Kredensial sinkron khusus per profil: hanya hash di server, bisa dicabut. Pengguna melihat label/status, tidak pernah nilai rahasia/hash (hak kolom dibatasi di bawah). Bukan sesi pengguna, bukan service-role.';

create table if not exists public.sync_summaries (
  id               uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null
                     references public.profiles (id) on delete cascade,
  source_label     text,
  data_as_of       timestamptz not null,
  received_at      timestamptz not null default now(),
  idempotency_key  text not null,
  payload          jsonb not null,
  unique (owner_profile_id, id),
  unique (owner_profile_id, idempotency_key)
);
comment on table public.sync_summaries is
  'Ringkasan terpilih satu arah dari mesin private, idempoten per profil. Ditulis hanya jalur sinkron server untuk profil itu; pengguna hanya membaca miliknya. Definisi field/frekuensi/retensi menunggu keputusan Paint/Netsu.';

create table if not exists public.security_log (
  id               uuid primary key default gen_random_uuid(),
  owner_profile_id uuid references public.profiles (id) on delete set null,
  event            text not null,
  detail           jsonb,
  created_at       timestamptz not null default now()
);
comment on table public.security_log is
  'Log keamanan auth/sinkron ditulis server; pengguna hanya membaca kejadian miliknya. Detail minimal, tanpa isi keuangan. owner_profile_id NULL untuk kejadian sebelum login.';

-- =====================================================================
-- 6. Indeks minimum
-- =====================================================================

create index if not exists accounts_owner_rak_idx
  on public.accounts (owner_profile_id, rak);
create index if not exists positions_owner_account_idx
  on public.positions (owner_profile_id, account_id);
create index if not exists pending_orders_owner_account_idx
  on public.pending_orders (owner_profile_id, account_id);
create index if not exists closed_deals_owner_account_idx
  on public.closed_deals (owner_profile_id, account_id);
create index if not exists closed_deals_owner_closed_idx
  on public.closed_deals (owner_profile_id, closed_at);
create index if not exists setting_audit_owner_setting_idx
  on public.setting_audit_log (owner_profile_id, setting_id, changed_at);
create index if not exists sync_summaries_owner_received_idx
  on public.sync_summaries (owner_profile_id, received_at);

-- Trigger updated_at untuk tabel yang memilikinya.
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'accounts', 'terminals', 'eas', 'positions',
    'pending_orders', 'closed_deals', 'targets_notes',
    'profile_settings', 'fx_manual_overrides'
  ]
  loop
    execute format('drop trigger if exists %I_set_updated_at on public.%I', t, t);
    execute format(
      'create trigger %I_set_updated_at before update on public.%I '
      'for each row execute function public.set_updated_at()', t, t);
  end loop;
end;
$$;

-- =====================================================================
-- 7. RLS aktif di SEMUA tabel publik + kebijakan per tabel
--    Pola pemilik: USING/WITH CHECK (owner_profile_id = auth.uid()).
--    Tidak ada kebijakan untuk anon. Tidak ada kebijakan admin pada
--    tabel keuangan/setting/audit/ringkasan.
-- =====================================================================

alter table public.profiles          enable row level security;
alter table public.profile_roles     enable row level security;
alter table public.accounts          enable row level security;
alter table public.terminals         enable row level security;
alter table public.eas               enable row level security;
alter table public.positions         enable row level security;
alter table public.pending_orders    enable row level security;
alter table public.closed_deals      enable row level security;
alter table public.targets_notes     enable row level security;
alter table public.profile_settings  enable row level security;
alter table public.setting_audit_log enable row level security;
alter table public.fx_manual_overrides enable row level security;
alter table public.fx_reference_rates  enable row level security;
alter table public.sync_credentials  enable row level security;
alter table public.sync_summaries    enable row level security;
alter table public.security_log      enable row level security;

-- 7.1 profiles: baris sendiri; INSERT hanya trigger daftar (server);
--     DELETE lewat alur hapus akun (server), bukan klien.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 7.2 profile_roles: baca peran sendiri saja; tulis hanya server.
drop policy if exists profile_roles_select_own on public.profile_roles;
create policy profile_roles_select_own on public.profile_roles
  for select to authenticated
  using (owner_profile_id = (select auth.uid()));

-- 7.3 Tabel keuangan + target + kurs manual: pemilik penuh.
--     (Jalur sinkron server menulis atas nama satu profil lewat
--     fungsi server teraudit, bukan lewat kebijakan klien ini.)
do $$
declare
  t text;
begin
  foreach t in array array[
    'accounts', 'terminals', 'eas', 'positions', 'pending_orders',
    'closed_deals', 'targets_notes', 'fx_manual_overrides'
  ]
  loop
    execute format('drop policy if exists %I_select_own on public.%I', t, t);
    execute format(
      'create policy %I_select_own on public.%I for select to authenticated '
      'using (owner_profile_id = (select auth.uid()))', t, t);
    execute format('drop policy if exists %I_insert_own on public.%I', t, t);
    execute format(
      'create policy %I_insert_own on public.%I for insert to authenticated '
      'with check (owner_profile_id = (select auth.uid()))', t, t);
    execute format('drop policy if exists %I_update_own on public.%I', t, t);
    execute format(
      'create policy %I_update_own on public.%I for update to authenticated '
      'using (owner_profile_id = (select auth.uid())) '
      'with check (owner_profile_id = (select auth.uid()))', t, t);
    execute format('drop policy if exists %I_delete_own on public.%I', t, t);
    execute format(
      'create policy %I_delete_own on public.%I for delete to authenticated '
      'using (owner_profile_id = (select auth.uid()))', t, t);
  end loop;
end;
$$;

-- 7.4 profile_settings: pemilik penuh (upsert konflik
--     owner_profile_id,setting_id sesuai adapter Saori).
drop policy if exists profile_settings_select_own on public.profile_settings;
create policy profile_settings_select_own on public.profile_settings
  for select to authenticated
  using (owner_profile_id = (select auth.uid()));

drop policy if exists profile_settings_insert_own on public.profile_settings;
create policy profile_settings_insert_own on public.profile_settings
  for insert to authenticated
  with check (owner_profile_id = (select auth.uid()));

drop policy if exists profile_settings_update_own on public.profile_settings;
create policy profile_settings_update_own on public.profile_settings
  for update to authenticated
  using (owner_profile_id = (select auth.uid()))
  with check (owner_profile_id = (select auth.uid()));

drop policy if exists profile_settings_delete_own on public.profile_settings;
create policy profile_settings_delete_own on public.profile_settings
  for delete to authenticated
  using (owner_profile_id = (select auth.uid()));

-- 7.5 setting_audit_log: baca + tambah milik sendiri; tidak bisa
--     diubah/dihapus pengguna (append-only).
drop policy if exists setting_audit_log_select_own on public.setting_audit_log;
create policy setting_audit_log_select_own on public.setting_audit_log
  for select to authenticated
  using (owner_profile_id = (select auth.uid()));

drop policy if exists setting_audit_log_insert_own on public.setting_audit_log;
create policy setting_audit_log_insert_own on public.setting_audit_log
  for insert to authenticated
  with check (
    owner_profile_id = (select auth.uid())
    and changed_by = (select auth.uid())
  );

-- 7.6 fx_reference_rates: hanya-baca pengguna masuk; tulis server.
drop policy if exists fx_reference_rates_select_authenticated on public.fx_reference_rates;
create policy fx_reference_rates_select_authenticated on public.fx_reference_rates
  for select to authenticated
  using (true);

-- 7.7 sync_credentials: baca label/status milik sendiri (hash
--     dibatasi hak kolom), cabut milik sendiri; buat hanya server.
drop policy if exists sync_credentials_select_own on public.sync_credentials;
create policy sync_credentials_select_own on public.sync_credentials
  for select to authenticated
  using (owner_profile_id = (select auth.uid()));

drop policy if exists sync_credentials_update_own on public.sync_credentials;
create policy sync_credentials_update_own on public.sync_credentials
  for update to authenticated
  using (owner_profile_id = (select auth.uid()))
  with check (owner_profile_id = (select auth.uid()));

-- 7.8 sync_summaries: baca milik sendiri; tulis hanya jalur sinkron
--     server (koreksi = kiriman baru, bukan UPDATE).
drop policy if exists sync_summaries_select_own on public.sync_summaries;
create policy sync_summaries_select_own on public.sync_summaries
  for select to authenticated
  using (owner_profile_id = (select auth.uid()));

-- 7.9 security_log: baca kejadian sendiri; tulis hanya server.
drop policy if exists security_log_select_own on public.security_log;
create policy security_log_select_own on public.security_log
  for select to authenticated
  using (owner_profile_id = (select auth.uid()));

-- =====================================================================
-- 8. Hak akses (RLS tetap penegak; anon tidak dapat apa pun)
-- =====================================================================

revoke all on all tables in schema public from anon;

grant select, update on public.profiles to authenticated;
grant select on public.profile_roles to authenticated;
grant select, insert, update, delete on
  public.accounts, public.terminals, public.eas, public.positions,
  public.pending_orders, public.closed_deals, public.targets_notes,
  public.profile_settings, public.fx_manual_overrides
  to authenticated;
grant select, insert on public.setting_audit_log to authenticated;
grant select on public.fx_reference_rates to authenticated;
grant select on public.sync_summaries, public.security_log to authenticated;

-- sync_credentials: hash tidak pernah keluar ke klien.
revoke all on public.sync_credentials from authenticated;
grant select (id, owner_profile_id, label, created_at, last_used_at, revoked_at)
  on public.sync_credentials to authenticated;
grant update (revoked_at) on public.sync_credentials to authenticated;

commit;

-- =====================================================================
-- Pemeriksaan sesudah pasang (jalankan manual, jangan di-commit
-- sebagai bagian migrasi; acuan pemeriksaan pendahuluan Itaking):
--
-- 1) Tabel publik tanpa RLS — wajib 0 baris:
--    select relname from pg_class c
--    join pg_namespace n on n.oid = c.relnamespace
--    where n.nspname = 'public' and c.relkind = 'r'
--      and not c.relrowsecurity;
--
-- 2) Tabel publik tanpa owner_profile_id — wajib hanya
--    fx_reference_rates (referensi bersama, disepakati di kepala
--    berkas ini):
--    select table_name from information_schema.tables t
--    where table_schema = 'public'
--      and not exists (select 1 from information_schema.columns c
--        where c.table_schema = 'public'
--          and c.table_name = t.table_name
--          and c.column_name = 'owner_profile_id');
--
-- 3) Kebijakan per tabel per operasi — periksa manual: semua
--    qual/with_check mengikat owner_profile_id = auth.uid() (atau
--    id = auth.uid() untuk profiles), tidak ada kebijakan anon,
--    tidak ada SELECT admin pada tabel keuangan (ISO-16):
--    select tablename, cmd, policyname, qual, with_check
--    from pg_policies where schemaname = 'public'
--    order by tablename, cmd;
--
-- Sesudah itu: buat dua akun uji buatan A/B + admin uji, jalankan
-- uji isolasi 36 kasus Itaking apa adanya. Gerbang fondasi belum
-- lulus sebelum isolasi terbukti dan Auth teruji akun uji.
-- =====================================================================
