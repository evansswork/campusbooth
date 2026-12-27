-- ============================================================
-- Migrasi: perbaikan aturan RPC acara dan reservasi
--   1. create_event        : slug hanya huruf kecil, angka, tanda hubung
--   2. publish_event       : wajib rekening, gambar denah, ukuran lahan
--   3. finish_event        : tolak bila pembayaran belum tuntas
--   4. cancel_reservation  : jaga jalur refund di acara yang dibatalkan
--   5. expire_overdue_payments : berlaku di semua status acara
-- Isi fungsi lain sama dengan versi sebelumnya. Aman dijalankan ulang.
-- ============================================================

-- ------------------------------------------------------------
-- 1. create_event
-- ------------------------------------------------------------
create or replace function public.create_event(
  p_slug text,
  p_name text,
  p_location text,
  p_start_date date,
  p_end_date date,
  p_registration_opens_at timestamptz,
  p_registration_closes_at timestamptz,
  p_description text default null,
  p_payment_bank text default null,
  p_payment_account_no text default null,
  p_payment_account_name text default null,
  p_payment_instructions text default null,
  p_contact_name text default null,
  p_contact_whatsapp text default null,
  p_contact_email text default null,
  p_service_hours text default null
)
returns public.events
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid;
  v_slug  text;
  v_event public.events;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  if not private.can_chair() then
    raise exception 'Hanya akun yang ditunjuk sebagai Ketua yang boleh membuat acara'
      using errcode = '42501';
  end if;

  v_slug := lower(trim(coalesce(p_slug, '')));
  if v_slug !~ '^[a-z0-9-]+$' then
    raise exception 'Slug acara wajib diisi dan hanya boleh berisi huruf kecil, angka, dan tanda hubung'
      using errcode = '22023';
  end if;

  if nullif(trim(p_name), '') is null then
    raise exception 'Nama acara wajib diisi'
      using errcode = '22023';
  end if;

  if nullif(trim(p_location), '') is null then
    raise exception 'Lokasi acara wajib diisi'
      using errcode = '22023';
  end if;

  if p_start_date is null or p_end_date is null or p_end_date < p_start_date then
    raise exception 'Tanggal selesai acara harus sama atau setelah tanggal mulai'
      using errcode = '22023';
  end if;

  if p_registration_opens_at is null
     or p_registration_closes_at is null
     or p_registration_closes_at <= p_registration_opens_at then
    raise exception 'Waktu tutup pendaftaran harus setelah waktu buka pendaftaran'
      using errcode = '22023';
  end if;

  if exists (select 1 from public.events e where e.slug = v_slug) then
    raise exception 'Slug acara "%" sudah digunakan', v_slug
      using errcode = '23505';
  end if;

  insert into public.events (
    slug,
    name,
    description,
    location,
    start_date,
    end_date,
    registration_opens_at,
    registration_closes_at,
    payment_bank,
    payment_account_no,
    payment_account_name,
    payment_instructions,
    contact_name,
    contact_whatsapp,
    contact_email,
    service_hours,
    status,
    created_by
  )
  values (
    v_slug,
    trim(p_name),
    nullif(trim(p_description), ''),
    trim(p_location),
    p_start_date,
    p_end_date,
    p_registration_opens_at,
    p_registration_closes_at,
    nullif(trim(p_payment_bank), ''),
    nullif(trim(p_payment_account_no), ''),
    nullif(trim(p_payment_account_name), ''),
    nullif(trim(p_payment_instructions), ''),
    nullif(trim(p_contact_name), ''),
    nullif(trim(p_contact_whatsapp), ''),
    nullif(trim(p_contact_email), ''),
    nullif(trim(p_service_hours), ''),
    'draft',
    v_uid
  )
  returning * into v_event;

  insert into public.event_members (
    event_id,
    user_id,
    role,
    can_edit_map,
    can_verify_payment,
    added_by
  )
  values (
    v_event.id,
    v_uid,
    'ketua',
    true,
    true,
    v_uid
  );

  return v_event;
end;
$$;

revoke all on function public.create_event(
  text, text, text, date, date, timestamptz, timestamptz,
  text, text, text, text, text, text, text, text, text
) from public, anon;
grant execute on function public.create_event(
  text, text, text, date, date, timestamptz, timestamptz,
  text, text, text, text, text, text, text, text, text
) to authenticated;

-- ------------------------------------------------------------
-- 2. publish_event
-- ------------------------------------------------------------
create or replace function public.publish_event(p_event_id uuid)
returns public.events
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid         uuid;
  v_event       public.events;
  v_booth_count int;
  v_invalid_code text;
  v_overlap_a   text;
  v_overlap_b   text;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  if not private.is_ketua(p_event_id) then
    raise exception 'Hanya Ketua acara yang boleh menerbitkan acara'
      using errcode = '42501';
  end if;

  select *
    into v_event
    from public.events
   where id = p_event_id
     for update;

  if not found then
    raise exception 'Acara tidak ditemukan'
      using errcode = 'P0002';
  end if;

  perform 1
    from public.booths
   where event_id = p_event_id
     for update;

  if v_event.status <> 'draft' then
    raise exception 'Hanya acara berstatus Draf yang dapat diterbitkan'
      using errcode = 'P0001';
  end if;

  if nullif(trim(v_event.payment_bank), '') is null
     or nullif(trim(v_event.payment_account_no), '') is null
     or nullif(trim(v_event.payment_account_name), '') is null then
    raise exception 'Lengkapi bank, nomor, dan nama pemilik rekening pembayaran sebelum menerbitkan acara'
      using errcode = 'P0001';
  end if;

  if nullif(trim(v_event.map_image_path), '') is null then
    raise exception 'Unggah gambar denah sebelum menerbitkan acara'
      using errcode = 'P0001';
  end if;

  if v_event.area_width_m is null or v_event.area_length_m is null then
    raise exception 'Isi ukuran lahan sebelum menerbitkan acara'
      using errcode = 'P0001';
  end if;

  select count(*)
    into v_booth_count
    from public.booths
   where event_id = p_event_id;

  if v_booth_count < 1 then
    raise exception 'Acara harus memiliki minimal 1 booth sebelum diterbitkan'
      using errcode = 'P0001';
  end if;

  select b.code
    into v_invalid_code
    from public.booths b
   where b.event_id = p_event_id
     and (
       b.x_pct < 0
       or b.y_pct < 0
       or b.w_pct <= 0
       or b.h_pct <= 0
       or b.x_pct + b.w_pct > 100
       or b.y_pct + b.h_pct > 100
     )
   limit 1;

  if v_invalid_code is not null then
    raise exception 'Posisi atau ukuran booth "%" tidak valid', v_invalid_code
      using errcode = 'P0001';
  end if;

  select a.code, b.code
    into v_overlap_a, v_overlap_b
    from public.booths a
    join public.booths b
      on a.event_id = b.event_id
     and a.id < b.id
   where a.event_id = p_event_id
     and a.x_pct < b.x_pct + b.w_pct
     and a.x_pct + a.w_pct > b.x_pct
     and a.y_pct < b.y_pct + b.h_pct
     and a.y_pct + a.h_pct > b.y_pct
   limit 1;

  if v_overlap_a is not null then
    raise exception 'Booth "%" dan "%" saling bertumpuk pada denah', v_overlap_a, v_overlap_b
      using errcode = 'P0001';
  end if;

  perform set_config('campusbooth.rpc_bypass', 'on', true);

  update public.events
     set status             = 'published',
         first_published_at = coalesce(first_published_at, now())
   where id = p_event_id
  returning * into v_event;

  return v_event;
end;
$$;

revoke all on function public.publish_event(uuid) from public, anon;
grant execute on function public.publish_event(uuid) to authenticated;

-- ------------------------------------------------------------
-- 3. finish_event
-- ------------------------------------------------------------
create or replace function public.finish_event(p_event_id uuid)
returns public.events
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid;
  v_event public.events;
  v_aktif int;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  if not private.is_ketua(p_event_id) then
    raise exception 'Hanya Ketua acara yang boleh menyelesaikan acara'
      using errcode = '42501';
  end if;

  select *
    into v_event
    from public.events
   where id = p_event_id
     for update;

  if not found then
    raise exception 'Acara tidak ditemukan'
      using errcode = 'P0002';
  end if;

  if v_event.status <> 'published' then
    raise exception 'Hanya acara berstatus Terbit yang dapat ditandai Selesai'
      using errcode = 'P0001';
  end if;

  select count(*)
    into v_aktif
    from public.applications a
   where a.event_id = p_event_id
     and a.status in ('awaiting_payment', 'payment_review');

  if v_aktif > 0 then
    raise exception 'Acara belum bisa ditandai Selesai. Masih ada % reservasi yang pembayarannya belum tuntas', v_aktif
      using errcode = 'P0001';
  end if;

  perform set_config('campusbooth.rpc_bypass', 'on', true);

  update public.events
     set status = 'finished'
   where id = p_event_id
  returning * into v_event;

  return v_event;
end;
$$;

revoke all on function public.finish_event(uuid) from public, anon;
grant execute on function public.finish_event(uuid) to authenticated;

-- ------------------------------------------------------------
-- 4. cancel_reservation
-- Saat acara Dibatalkan, bukti yang masih diperiksa harus diputuskan lewat
-- verify_payment (jadi Menunggu Refund) atau reject_payment_proof.
-- ------------------------------------------------------------
create or replace function public.cancel_reservation(
  p_application_id uuid,
  p_reason text default null
)
returns public.applications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid;
  v_event_id uuid;
  v_booth_id uuid;
  v_event    public.events;
  v_app      public.applications;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  select a.event_id, a.booth_id
    into v_event_id, v_booth_id
    from public.applications a
   where a.id = p_application_id;

  if not found then
    raise exception 'Pengajuan tidak ditemukan'
      using errcode = 'P0002';
  end if;

  if not private.is_ketua(v_event_id) then
    raise exception 'Hanya Ketua acara yang boleh membatalkan reservasi'
      using errcode = '42501';
  end if;

  -- Lock urutan kanonik: events -> booths -> applications
  select * into v_event from public.events where id = v_event_id for update;
  perform 1 from public.booths where id = v_booth_id for update;

  select *
    into v_app
    from public.applications
   where id = p_application_id
     for update;

  if v_app.status not in ('awaiting_payment', 'payment_review') then
    raise exception 'Hanya reservasi berstatus Menunggu Pembayaran atau Pembayaran Sedang Diverifikasi yang dapat dibatalkan'
      using errcode = 'P0001';
  end if;

  if v_event.status = 'cancelled' and v_app.status = 'payment_review' then
    raise exception 'Acara sudah dibatalkan. Verifikasi atau tolak bukti pembayaran ini supaya hak refund tenant tidak hilang'
      using errcode = 'P0001';
  end if;

  update public.applications
     set status        = 'cancelled',
         cancel_reason = nullif(trim(p_reason), ''),
         closes_booth  = case when is_reopened_slot then true else closes_booth end
   where id = p_application_id
  returning * into v_app;

  if v_app.is_reopened_slot then
    update public.booths
       set reopened_until = null
     where id = v_booth_id;
  end if;

  update public.payment_proofs
     set status          = 'rejected',
         rejected_reason = coalesce(nullif(trim(p_reason), ''), 'Reservasi dibatalkan oleh Ketua'),
         reviewed_by     = v_uid,
         reviewed_at     = now()
   where application_id = p_application_id
     and status = 'pending';

  return v_app;
end;
$$;

revoke all on function public.cancel_reservation(uuid, text) from public, anon;
grant execute on function public.cancel_reservation(uuid, text) to authenticated;

-- ------------------------------------------------------------
-- 5. expire_overdue_payments
-- Tanpa syarat status acara, supaya tidak ada reservasi yang menggantung di
-- acara yang sudah Selesai. Jadwal pg_cron tidak berubah.
-- ------------------------------------------------------------
create or replace function private.expire_overdue_payments()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app   record;
  v_count int := 0;
begin
  for v_app in
    select a.id, a.booth_id, a.is_reopened_slot
      from public.applications a
     where a.status = 'awaiting_payment'
       and a.payment_deadline < now()
     order by a.payment_deadline
       for update of a skip locked
  loop
    update public.applications
       set status        = 'cancelled',
           cancel_reason = 'Tenggat pembayaran terlewati (dibatalkan otomatis)',
           closes_booth  = case when is_reopened_slot then true else closes_booth end
     where id = v_app.id
       and status = 'awaiting_payment';

    if v_app.is_reopened_slot then
      update public.booths
         set reopened_until = null
       where id = v_app.booth_id;
    end if;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function private.expire_overdue_payments() from public, anon, authenticated;
