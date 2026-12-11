-- ============================================================
-- Migrasi 5 : enum, events, event_members, booths
-- Fitur Doc: 2, 3, 4, 5, 6, 7, 14 (plus TTD/cap bagian 3b)
-- ============================================================

-- ------------------------------------------------------------
-- Helper trigger: perbarui kolom updated_at otomatis saat UPDATE
-- ------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function private.set_updated_at() from public, anon, authenticated;

-- ------------------------------------------------------------
-- Enum status
-- ------------------------------------------------------------
create type public.event_status as enum (
  'draft',
  'published',
  'finished',
  'cancelled'
);

create type public.application_status as enum (
  'submitted',        -- Menunggu Review
  'rejected',         -- Ditolak
  'withdrawn',        -- Ditarik
  'awaiting_payment', -- Menunggu Pembayaran
  'payment_review',   -- Pembayaran Sedang Diverifikasi
  'confirmed',        -- Reservasi Terkonfirmasi
  'cancelled',        -- Dibatalkan
  'resigned',         -- Mengundurkan Diri
  'awaiting_refund',  -- Menunggu Refund
  'refunded'          -- Refund Selesai
);

create type public.proof_status as enum (
  'pending',
  'accepted',
  'rejected'
);

-- ------------------------------------------------------------
-- Tabel events
-- ------------------------------------------------------------
create table public.events (
  id                     uuid primary key default gen_random_uuid(),
  slug                   text not null unique,
  name                   text not null,
  description            text,
  location               text not null,
  start_date             date not null,
  end_date               date not null,
  registration_opens_at  timestamptz not null,
  registration_closes_at timestamptz not null,
  payment_bank           text,
  payment_account_no     text,
  payment_account_name   text,
  payment_instructions   text,
  contact_name           text,
  contact_whatsapp       text,
  contact_email          text,
  service_hours          text,
  signer_name            text,
  signer_title           text,
  signature_path         text,
  stamp_path             text,
  map_image_path         text,
  map_width_px           int,
  map_height_px          int,
  area_width_m           numeric(6,2),
  area_length_m          numeric(6,2),
  map_version            int not null default 1,
  status                 public.event_status not null default 'draft',
  first_published_at     timestamptz,
  first_approved_at      timestamptz,
  cancelled_reason       text,
  cancelled_at           timestamptz,
  created_by             uuid not null references public.profiles (id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),

  constraint events_dates_valid check (end_date >= start_date),
  constraint events_registration_window_valid check (registration_closes_at > registration_opens_at),
  constraint events_map_version_positive check (map_version >= 1),
  constraint events_map_width_positive check (map_width_px is null or map_width_px > 0),
  constraint events_map_height_positive check (map_height_px is null or map_height_px > 0),
  constraint events_area_width_positive check (area_width_m is null or area_width_m > 0),
  constraint events_area_length_positive check (area_length_m is null or area_length_m > 0)
);

alter table public.events enable row level security;

create index events_status_idx on public.events (status);
create index events_created_by_idx on public.events (created_by);

create trigger events_set_updated_at
  before update on public.events
  for each row execute function private.set_updated_at();

-- ------------------------------------------------------------
-- Tabel event_members (Ketua & panitia per acara)
-- ------------------------------------------------------------
create table public.event_members (
  event_id           uuid not null references public.events (id) on delete cascade,
  user_id            uuid not null references public.profiles (id) on delete cascade,
  role               text not null check (role in ('ketua', 'panitia')),
  can_edit_map       boolean not null default false,
  can_verify_payment boolean not null default false,
  added_by           uuid references public.profiles (id),
  created_at         timestamptz not null default now(),

  primary key (event_id, user_id)
);

alter table public.event_members enable row level security;

-- Satu Ketua per acara
create unique index one_chair_per_event
  on public.event_members (event_id)
  where role = 'ketua';

create index event_members_user_id_idx on public.event_members (user_id);

-- ------------------------------------------------------------
-- Tabel booths (booth di denah acara)
-- ------------------------------------------------------------
create table public.booths (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references public.events (id) on delete cascade,
  code           text not null,
  x_pct          numeric(6,3) not null,
  y_pct          numeric(6,3) not null,
  w_pct          numeric(6,3) not null,
  h_pct          numeric(6,3) not null,
  price          int not null check (price >= 0),
  facilities     text[] not null default '{}',
  reopened_until timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  constraint booths_event_code_unique unique (event_id, code),
  constraint booths_position_non_negative check (x_pct >= 0 and y_pct >= 0),
  constraint booths_size_positive check (w_pct > 0 and h_pct > 0),
  constraint booths_within_bounds check (x_pct + w_pct <= 100 and y_pct + h_pct <= 100)
);

alter table public.booths enable row level security;

create trigger booths_set_updated_at
  before update on public.booths
  for each row execute function private.set_updated_at();
