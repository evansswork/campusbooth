-- ============================================================
-- Migrasi Evan: verifikasi surat, feedback acara, laporan lintas
-- acara, dan daftar akun untuk Superadmin
-- Fitur Doc: 16 (halaman verifikasi surat), 17, 19, S01
-- ============================================================

-- ------------------------------------------------------------
-- 1. verify_letter: data publik minimal untuk /verifikasi/[nomor]
-- Tidak mengembalikan nominal, email, nomor WA, atau data pribadi.
-- ------------------------------------------------------------
create or replace function public.verify_letter(p_number text)
returns table (
  reservation_number text,
  is_valid           boolean,
  status             text,
  event_name         text,
  event_status       text,
  start_date         date,
  end_date           date,
  location           text,
  booth_code         text,
  business_name      text,
  verified_at        timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.reservation_number,
         a.status = 'confirmed' and e.status in ('published', 'finished'),
         a.status::text,
         e.name,
         e.status::text,
         e.start_date,
         e.end_date,
         e.location,
         b.code,
         a.business_name,
         a.verified_at
    from public.applications a
    join public.events e on e.id = a.event_id
    join public.booths b on b.id = a.booth_id
   where a.reservation_number = upper(trim(p_number));
$$;

revoke all on function public.verify_letter(text) from public;
grant execute on function public.verify_letter(text) to anon, authenticated;

-- ------------------------------------------------------------
-- 2. Feedback acara (fitur 17)
-- ------------------------------------------------------------
create table public.event_feedback (
  id                uuid primary key default gen_random_uuid(),
  application_id    uuid not null unique references public.applications (id) on delete cascade,
  event_id          uuid not null references public.events (id) on delete cascade,
  crowd_rating      smallint not null check (crowd_rating between 1 and 5),
  location_rating   smallint not null check (location_rating between 1 and 5),
  management_rating smallint not null check (management_rating between 1 and 5),
  suggestion        text check (char_length(suggestion) <= 1000),
  created_at        timestamptz not null default now()
);

alter table public.event_feedback enable row level security;

create index event_feedback_event_id_idx on public.event_feedback (event_id);

revoke all on public.event_feedback from anon, authenticated;
grant select on public.event_feedback to authenticated;

create policy "event_feedback: baca untuk tenant pemilik, ketua, superadmin"
  on public.event_feedback for select
  to authenticated
  using (
    private.is_ketua(event_id)
    or private.is_superadmin()
    or exists (
      select 1 from public.applications a
       where a.id = application_id
         and a.tenant_id = (select auth.uid())
    )
  );

-- Tenant mengirim feedback: reservasi Terkonfirmasi, acara Selesai, sekali saja
create or replace function public.submit_event_feedback(
  p_application_id    uuid,
  p_crowd_rating      int,
  p_location_rating   int,
  p_management_rating int,
  p_suggestion        text default null
)
returns public.event_feedback
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid;
  v_app      public.applications;
  v_event    public.events;
  v_feedback public.event_feedback;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu' using errcode = '42501';
  end if;

  select * into v_app from public.applications where id = p_application_id;
  if not found or v_app.tenant_id <> v_uid then
    raise exception 'Pengajuan tidak ditemukan' using errcode = 'P0002';
  end if;

  select * into v_event from public.events where id = v_app.event_id;

  if v_app.status <> 'confirmed' then
    raise exception 'Feedback hanya untuk reservasi Terkonfirmasi' using errcode = 'P0001';
  end if;

  if v_event.status <> 'finished' then
    raise exception 'Feedback bisa dikirim setelah acara ditandai Selesai' using errcode = 'P0001';
  end if;

  if p_crowd_rating not between 1 and 5
     or p_location_rating not between 1 and 5
     or p_management_rating not between 1 and 5 then
    raise exception 'Setiap penilaian harus bernilai 1 sampai 5' using errcode = '22023';
  end if;

  if exists (select 1 from public.event_feedback where application_id = p_application_id) then
    raise exception 'Feedback untuk booth ini sudah dikirim' using errcode = '23505';
  end if;

  insert into public.event_feedback (
    application_id, event_id, crowd_rating, location_rating, management_rating, suggestion
  )
  values (
    p_application_id, v_app.event_id, p_crowd_rating, p_location_rating, p_management_rating,
    nullif(trim(p_suggestion), '')
  )
  returning * into v_feedback;

  return v_feedback;
end;
$$;

revoke all on function public.submit_event_feedback(uuid, int, int, int, text) from public, anon;
grant execute on function public.submit_event_feedback(uuid, int, int, int, text) to authenticated;

-- Ringkasan untuk Ketua: jumlah respons dan rata-rata skor
create or replace function public.event_feedback_summary(p_event_id uuid)
returns table (
  confirmed_tenants     int,
  responses             int,
  avg_crowd             numeric,
  avg_location          numeric,
  avg_management        numeric,
  avg_overall           numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.is_ketua(p_event_id) or private.is_superadmin()) then
    raise exception 'Hanya Ketua acara yang boleh melihat ringkasan feedback' using errcode = '42501';
  end if;

  return query
  select
    (select count(*)::int from public.applications a
      where a.event_id = p_event_id and a.status = 'confirmed'),
    count(f.id)::int,
    round(avg(f.crowd_rating), 2),
    round(avg(f.location_rating), 2),
    round(avg(f.management_rating), 2),
    round(avg((f.crowd_rating + f.location_rating + f.management_rating) / 3.0), 2)
  from public.event_feedback f
  where f.event_id = p_event_id;
end;
$$;

revoke all on function public.event_feedback_summary(uuid) from public, anon;
grant execute on function public.event_feedback_summary(uuid) to authenticated;

-- ------------------------------------------------------------
-- 3. Laporan lintas acara (fitur 19, bagian Superadmin)
-- Ketua melapor tenant -> Superadmin meninjau -> jika terverifikasi,
-- tenant ditandai "Perlu Ditinjau" di acara lain.
-- ------------------------------------------------------------
create table public.cross_event_reports (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.profiles (id) on delete cascade,
  source_event_id uuid not null references public.events (id) on delete cascade,
  reported_by     uuid not null references public.profiles (id),
  reason          text not null check (char_length(reason) between 10 and 1000),
  status          text not null default 'menunggu'
                  check (status in ('menunggu', 'terverifikasi', 'ditolak')),
  review_note     text check (char_length(review_note) <= 1000),
  reviewed_by     uuid references public.profiles (id),
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now(),

  constraint cross_event_reports_unique unique (tenant_id, source_event_id)
);

alter table public.cross_event_reports enable row level security;

create index cross_event_reports_tenant_status_idx on public.cross_event_reports (tenant_id, status);
create index cross_event_reports_status_idx on public.cross_event_reports (status, created_at desc);

revoke all on public.cross_event_reports from anon, authenticated;
grant select on public.cross_event_reports to authenticated;

create policy "cross_event_reports: baca untuk ketua pelapor dan superadmin"
  on public.cross_event_reports for select
  to authenticated
  using (private.is_superadmin() or private.is_ketua(source_event_id));

-- Penanda "Perlu Ditinjau"
create or replace function private.needs_review(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.cross_event_reports r
     where r.tenant_id = p_tenant_id
       and r.status = 'terverifikasi'
  );
$$;

revoke all on function private.needs_review(uuid) from public, anon;
grant execute on function private.needs_review(uuid) to authenticated;

-- Ketua melaporkan tenant yang pernah mengajukan di acaranya
create or replace function public.report_tenant(
  p_event_id  uuid,
  p_tenant_id uuid,
  p_reason    text
)
returns public.cross_event_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid;
  v_reason text;
  v_report public.cross_event_reports;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu' using errcode = '42501';
  end if;

  if not private.is_ketua(p_event_id) then
    raise exception 'Hanya Ketua acara yang boleh melapor ke Superadmin' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.applications a
     where a.event_id = p_event_id and a.tenant_id = p_tenant_id
  ) then
    raise exception 'Tenant ini tidak pernah mengajukan booth di acara Anda' using errcode = 'P0002';
  end if;

  v_reason := trim(coalesce(p_reason, ''));
  if char_length(v_reason) < 10 then
    raise exception 'Alasan laporan minimal 10 karakter' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.cross_event_reports
     where tenant_id = p_tenant_id and source_event_id = p_event_id
  ) then
    raise exception 'Tenant ini sudah Anda laporkan dari acara ini' using errcode = '23505';
  end if;

  insert into public.cross_event_reports (tenant_id, source_event_id, reported_by, reason)
  values (p_tenant_id, p_event_id, v_uid, v_reason)
  returning * into v_report;

  return v_report;
end;
$$;

revoke all on function public.report_tenant(uuid, uuid, text) from public, anon;
grant execute on function public.report_tenant(uuid, uuid, text) to authenticated;

-- Superadmin meninjau laporan
create or replace function public.review_report(
  p_report_id uuid,
  p_status    text,
  p_note      text default null
)
returns public.cross_event_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.cross_event_reports;
begin
  if not private.is_superadmin() then
    raise exception 'Hanya Superadmin yang boleh meninjau laporan' using errcode = '42501';
  end if;

  if p_status not in ('terverifikasi', 'ditolak') then
    raise exception 'Status tinjauan harus terverifikasi atau ditolak' using errcode = '22023';
  end if;

  update public.cross_event_reports
     set status      = p_status,
         review_note = nullif(trim(p_note), ''),
         reviewed_by = auth.uid(),
         reviewed_at = now()
   where id = p_report_id
  returning * into v_report;

  if not found then
    raise exception 'Laporan tidak ditemukan' using errcode = 'P0002';
  end if;

  return v_report;
end;
$$;

revoke all on function public.review_report(uuid, text, text) from public, anon;
grant execute on function public.review_report(uuid, text, text) to authenticated;

-- Untuk halaman review pengajuan (Ketua): tenant mana yang Perlu Ditinjau
create or replace function public.tenant_review_flags(p_event_id uuid)
returns table (
  tenant_id        uuid,
  needs_review     boolean,
  verified_reports int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.is_ketua(p_event_id) or private.is_superadmin()) then
    raise exception 'Hanya Ketua acara yang boleh melihat penanda ini' using errcode = '42501';
  end if;

  return query
  select t.tenant_id,
         count(r.id) > 0,
         count(r.id)::int
    from (select distinct a.tenant_id from public.applications a where a.event_id = p_event_id) t
    left join public.cross_event_reports r
      on r.tenant_id = t.tenant_id and r.status = 'terverifikasi'
   group by t.tenant_id;
end;
$$;

revoke all on function public.tenant_review_flags(uuid) from public, anon;
grant execute on function public.tenant_review_flags(uuid) to authenticated;

-- ------------------------------------------------------------
-- 4. Daftar akun untuk Superadmin (layar S01: cari akun, tunjuk Ketua)
-- ------------------------------------------------------------
create or replace function public.admin_list_accounts(
  p_search text default null,
  p_limit  int default 50,
  p_offset int default 0
)
returns table (
  user_id          uuid,
  email            text,
  full_name        text,
  phone_wa         text,
  can_chair        boolean,
  is_superadmin    boolean,
  verified_reports int,
  created_at       timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := nullif(trim(p_search), '');
begin
  if not private.is_superadmin() then
    raise exception 'Hanya Superadmin yang boleh melihat daftar akun' using errcode = '42501';
  end if;

  return query
  select u.id,
         u.email::text,
         p.full_name,
         p.phone_wa,
         coalesce((u.raw_app_meta_data ->> 'can_chair')::boolean, false),
         coalesce(u.raw_app_meta_data ->> 'role', '') = 'superadmin',
         (select count(*)::int from public.cross_event_reports r
           where r.tenant_id = u.id and r.status = 'terverifikasi'),
         u.created_at
    from auth.users u
    left join public.profiles p on p.id = u.id
   where v_search is null
      or u.email ilike '%' || v_search || '%'
      or p.full_name ilike '%' || v_search || '%'
   order by u.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke all on function public.admin_list_accounts(text, int, int) from public, anon;
grant execute on function public.admin_list_accounts(text, int, int) to authenticated;