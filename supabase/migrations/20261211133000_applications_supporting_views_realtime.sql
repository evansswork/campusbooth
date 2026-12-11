-- ============================================================
-- Migrasi 7 : sequence nomor reservasi, applications,
--             payment_proofs, booth_designs, tenant_evaluations,
--             event_restrictions, RLS, view publik, dan Realtime
-- Fitur Doc: 9–16, 18, 19, 20
-- ============================================================

-- ------------------------------------------------------------
-- Sequence nomor reservasi (CB-{tahun}-{6 digit})
-- Hanya diakses dari RPC verify_payment (security definer).
-- ------------------------------------------------------------
create sequence if not exists public.reservation_number_seq
  start with 1
  increment by 1;

revoke all on sequence public.reservation_number_seq from public, anon, authenticated;

-- ------------------------------------------------------------
-- Tabel applications
-- ------------------------------------------------------------
create table public.applications (
  id                  uuid primary key default gen_random_uuid(),
  event_id            uuid not null references public.events (id) on delete restrict,
  booth_id            uuid not null references public.booths (id) on delete restrict,
  tenant_id           uuid not null references public.profiles (id) on delete restrict,
  business_name       text not null,
  category            text not null,
  description         text not null,
  proposal_path       text not null,
  price_snapshot      int not null check (price_snapshot >= 0),
  status              public.application_status not null default 'submitted',
  terms_accepted_at   timestamptz,
  is_reopened_slot    boolean not null default false,
  rejected_reason     text,
  decided_by          uuid references public.profiles (id),
  decided_at          timestamptz,
  amount              int check (amount is null or amount >= 0),
  payment_deadline    timestamptz,
  verified_by         uuid references public.profiles (id),
  verified_at         timestamptz,
  reservation_number  text unique,
  letter_emailed_at   timestamptz,
  closes_booth        boolean not null default false,
  cancel_reason       text,
  refund_bank         text,
  refund_account_no   text,
  refund_account_name text,
  refund_proof_path   text,
  refunded_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

alter table public.applications enable row level security;

-- Satu booth hanya punya satu reservasi hidup
create unique index one_live_per_booth
  on public.applications (booth_id)
  where status in ('awaiting_payment', 'payment_review', 'confirmed');

-- Satu pengajuan aktif per tenant per acara
create unique index one_active_per_tenant
  on public.applications (event_id, tenant_id)
  where status in ('submitted', 'awaiting_payment', 'payment_review', 'confirmed');

create index applications_event_status_idx on public.applications (event_id, status);
create index applications_booth_status_idx on public.applications (booth_id, status);
create index applications_tenant_id_idx on public.applications (tenant_id);

create trigger applications_set_updated_at
  before update on public.applications
  for each row execute function private.set_updated_at();

-- ------------------------------------------------------------
-- Tabel payment_proofs (riwayat unggah bukti bayar)
-- ------------------------------------------------------------
create table public.payment_proofs (
  id                uuid primary key default gen_random_uuid(),
  application_id    uuid not null references public.applications (id) on delete cascade,
  file_path         text not null,
  uploaded_at       timestamptz not null default now(),
  status            public.proof_status not null default 'pending',
  rejected_reason   text,
  resubmit_deadline timestamptz,
  reviewed_by       uuid references public.profiles (id),
  reviewed_at       timestamptz
);

alter table public.payment_proofs enable row level security;

create index payment_proofs_application_uploaded_idx
  on public.payment_proofs (application_id, uploaded_at desc);

-- ------------------------------------------------------------
-- Tabel booth_designs (kustomisasi booth terkonfirmasi)
-- ------------------------------------------------------------
create table public.booth_designs (
  application_id uuid primary key references public.applications (id) on delete cascade,
  template       text check (template in ('tenda', 'meja', 'gerobak')),
  color          text,
  logo_path      text,
  sign_text      text check (char_length(sign_text) <= 30),
  reset_by       uuid references public.profiles (id),
  reset_reason   text,
  reset_at       timestamptz,
  updated_at     timestamptz not null default now()
);

alter table public.booth_designs enable row level security;

create trigger booth_designs_set_updated_at
  before update on public.booth_designs
  for each row execute function private.set_updated_at();

-- ------------------------------------------------------------
-- Tabel tenant_evaluations (evaluasi internal Ketua)
-- ------------------------------------------------------------
create table public.tenant_evaluations (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.applications (id) on delete cascade,
  attendance     text not null check (attendance in ('hadir', 'terlambat', 'tidak_hadir')),
  cleanliness    text not null check (cleanliness in ('baik', 'cukup', 'kurang')),
  compliance     text not null check (compliance in ('baik', 'cukup', 'kurang')),
  incident       text,
  follow_up      text,
  evaluated_by   uuid not null references public.profiles (id),
  created_at     timestamptz not null default now()
);

alter table public.tenant_evaluations enable row level security;

-- ------------------------------------------------------------
-- Tabel event_restrictions (pembatasan tenant di satu acara)
-- ------------------------------------------------------------
create table public.event_restrictions (
  event_id      uuid not null references public.events (id) on delete cascade,
  tenant_id     uuid not null references public.profiles (id),
  reason        text not null,
  restricted_by uuid not null references public.profiles (id),
  created_at    timestamptz not null default now(),

  primary key (event_id, tenant_id)
);

alter table public.event_restrictions enable row level security;

create index event_restrictions_tenant_id_idx on public.event_restrictions (tenant_id);

-- ------------------------------------------------------------
-- Fungsi pembantu RLS tambahan (untuk booth_designs & profiles)
-- Menghindari kegagalan subquery saat anon/pengunjung tidak
-- memiliki izin SELECT pada tabel applications.
-- ------------------------------------------------------------
create or replace function private.is_confirmed_public_application(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.applications a
      join public.events e on e.id = a.event_id
     where a.id = p_application_id
       and a.status = 'confirmed'
       and e.status in ('published', 'finished', 'cancelled')
  );
$$;

create or replace function private.can_read_booth_design(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.applications a
      join public.events e on e.id = a.event_id
     where a.id = p_application_id
       and (
         (a.status = 'confirmed' and e.status in ('published', 'finished', 'cancelled'))
         or a.tenant_id = (select auth.uid())
         or private.is_panitia(a.event_id)
         or private.is_superadmin()
       )
  );
$$;

create or replace function private.can_read_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.is_superadmin()
    or exists (
      select 1
        from public.event_members em
       where em.user_id = p_profile_id
         and private.is_panitia(em.event_id)
    )
    or exists (
      select 1
        from public.applications a
       where a.tenant_id = p_profile_id
         and (
           private.is_ketua(a.event_id)
           or private.punya_izin(a.event_id, 'verifikasi')
         )
    )
    or exists (
      select 1
        from public.event_restrictions er
       where er.tenant_id = p_profile_id
         and (
           private.is_ketua(er.event_id)
           or private.punya_izin(er.event_id, 'verifikasi')
         )
    );
$$;

revoke all on function private.is_confirmed_public_application(uuid) from public;
grant execute on function private.is_confirmed_public_application(uuid) to anon, authenticated;

revoke all on function private.can_read_booth_design(uuid) from public, anon;
grant execute on function private.can_read_booth_design(uuid) to authenticated;

revoke all on function private.can_read_profile(uuid) from public, anon;
grant execute on function private.can_read_profile(uuid) to authenticated;

-- ------------------------------------------------------------
-- Policy RLS: public.applications
-- Semua perubahan status lewat RPC; tidak ada direct write.
-- ------------------------------------------------------------
create policy "applications: baca untuk pemilik, panitia verifikasi, dan superadmin"
  on public.applications for select
  to authenticated
  using (
    tenant_id = (select auth.uid())
    or private.is_ketua(event_id)
    or private.punya_izin(event_id, 'verifikasi')
    or private.is_superadmin()
  );

-- ------------------------------------------------------------
-- Policy RLS: public.payment_proofs
-- Tidak ada direct write.
-- ------------------------------------------------------------
create policy "payment_proofs: baca untuk pemilik, panitia verifikasi, dan superadmin"
  on public.payment_proofs for select
  to authenticated
  using (
    exists (
      select 1
        from public.applications a
       where a.id = application_id
         and (
           a.tenant_id = (select auth.uid())
           or private.is_ketua(a.event_id)
           or private.punya_izin(a.event_id, 'verifikasi')
           or private.is_superadmin()
         )
    )
  );

-- ------------------------------------------------------------
-- Policy RLS: public.booth_designs
-- Tidak ada direct write (lewat RPC).
-- ------------------------------------------------------------
create policy "booth_designs: baca publik untuk booth terkonfirmasi"
  on public.booth_designs for select
  to anon
  using (private.is_confirmed_public_application(application_id));

create policy "booth_designs: baca untuk pengunjung, pemilik, panitia, dan superadmin"
  on public.booth_designs for select
  to authenticated
  using (private.can_read_booth_design(application_id));

-- ------------------------------------------------------------
-- Policy RLS: public.tenant_evaluations
-- Tidak ada direct write (lewat RPC).
-- ------------------------------------------------------------
create policy "tenant_evaluations: baca untuk ketua dan superadmin"
  on public.tenant_evaluations for select
  to authenticated
  using (
    exists (
      select 1
        from public.applications a
       where a.id = application_id
         and (
           private.is_ketua(a.event_id)
           or private.is_superadmin()
         )
    )
  );

-- ------------------------------------------------------------
-- Policy RLS: public.event_restrictions
-- Tidak ada direct write (lewat RPC).
-- ------------------------------------------------------------
create policy "event_restrictions: baca untuk tenant, ketua, dan superadmin"
  on public.event_restrictions for select
  to authenticated
  using (
    tenant_id = (select auth.uid())
    or private.is_ketua(event_id)
    or private.is_superadmin()
  );

-- ------------------------------------------------------------
-- Tambahan policy RLS: public.profiles
-- Superadmin, sesama panitia acara, serta Ketua & panitia
-- berizin verifikasi untuk tenant yang mengajukan / dibatasi.
-- ------------------------------------------------------------
create policy "profiles: baca untuk panitia dan superadmin"
  on public.profiles for select
  to authenticated
  using (private.can_read_profile(id));

-- ------------------------------------------------------------
-- View publik status booth (security_invoker = true)
-- Helper di schema private mengambil status publik dari
-- applications & booth_designs tanpa membuka akses langsung
-- ke tabel applications bagi anon.
-- ------------------------------------------------------------
create or replace function private.get_booth_public_state(p_booth_id uuid)
returns table (
  status text,
  business_name text,
  design_template text,
  design_color text,
  design_logo_path text,
  design_sign_text text
)
language sql
stable
security definer
set search_path = ''
as $$
  with live_app as (
    select a.id, a.status, a.business_name
      from public.applications a
     where a.booth_id = p_booth_id
       and a.status in ('awaiting_payment', 'payment_review', 'confirmed')
     limit 1
  ),
  has_closed as (
    select exists (
      select 1
        from public.applications a
       where a.booth_id = p_booth_id
         and a.closes_booth = true
    ) as is_closed
  )
  select
    case
      when la.status = 'confirmed' then 'filled'
      when la.status in ('awaiting_payment', 'payment_review') then 'booked'
      when hc.is_closed then 'closed'
      else 'available'
    end as status,
    case
      when la.status = 'confirmed' then la.business_name
      else null
    end as business_name,
    case
      when la.status = 'confirmed' and bd.reset_at is null then bd.template
      else null
    end as design_template,
    case
      when la.status = 'confirmed' and bd.reset_at is null then bd.color
      else null
    end as design_color,
    case
      when la.status = 'confirmed' and bd.reset_at is null then bd.logo_path
      else null
    end as design_logo_path,
    case
      when la.status = 'confirmed' and bd.reset_at is null then bd.sign_text
      else null
    end as design_sign_text
  from has_closed hc
  left join live_app la on true
  left join public.booth_designs bd on bd.application_id = la.id;
$$;

revoke all on function private.get_booth_public_state(uuid) from public;
grant execute on function private.get_booth_public_state(uuid) to anon, authenticated;

create or replace view public.public_booth_status
with (security_invoker = true) as
select
  b.id as booth_id,
  b.event_id,
  b.code,
  b.x_pct,
  b.y_pct,
  b.w_pct,
  b.h_pct,
  round((b.w_pct / 100.0) * e.area_width_m, 2) as width_m,
  round((b.h_pct / 100.0) * e.area_length_m, 2) as length_m,
  b.price,
  b.facilities,
  b.reopened_until,
  s.status,
  s.business_name,
  s.design_template,
  s.design_color,
  s.design_logo_path,
  s.design_sign_text
from public.booths b
join public.events e
  on e.id = b.event_id
cross join lateral private.get_booth_public_state(b.id) s
where e.status in ('published', 'finished', 'cancelled');

grant select on public.public_booth_status to anon, authenticated;

-- ------------------------------------------------------------
-- Supabase Realtime (idempoten)
-- ------------------------------------------------------------
do $$
declare
  v_table text;
  v_tables text[] := array[
    'events',
    'booths',
    'applications',
    'payment_proofs',
    'booth_designs'
  ];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array v_tables loop
      if not exists (
        select 1
          from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end;
$$;
