-- ============================================================
-- Migrasi 9 : RPC siklus hidup lanjutan, pembatalan, mundur H-1,
--             refund, kustomisasi booth, evaluasi, dan pembatasan
--             (13 fungsi)
-- Fitur Doc: 7, 10, 13, 14, 15, 18, 19, 20
-- ============================================================

-- ------------------------------------------------------------
-- 1. revert_to_draft
-- Ketua mengembalikan acara Terbit ke Draf (hanya jika belum
-- ada pengajuan yang pernah disetujui).
-- ------------------------------------------------------------
create or replace function public.revert_to_draft(p_event_id uuid)
returns public.events
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid;
  v_event public.events;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  if not private.is_ketua(p_event_id) then
    raise exception 'Hanya Ketua acara yang boleh mengembalikan acara ke Draf'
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
    raise exception 'Hanya acara berstatus Terbit yang dapat dikembalikan ke Draf'
      using errcode = 'P0001';
  end if;

  if v_event.first_approved_at is not null then
    raise exception 'Acara tidak dapat dikembalikan ke Draf karena sudah ada pengajuan yang disetujui'
      using errcode = 'P0001';
  end if;

  perform set_config('campusbooth.rpc_bypass', 'on', true);

  update public.events
     set status = 'draft'
   where id = p_event_id
  returning * into v_event;

  return v_event;
end;
$$;

revoke all on function public.revert_to_draft(uuid) from public, anon;
grant execute on function public.revert_to_draft(uuid) to authenticated;

-- ------------------------------------------------------------
-- 2. withdraw_application
-- Tenant menarik pengajuan yang masih berstatus submitted.
-- ------------------------------------------------------------
create or replace function public.withdraw_application(p_application_id uuid)
returns public.applications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_app public.applications;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  select *
    into v_app
    from public.applications
   where id = p_application_id
     for update;

  if not found then
    raise exception 'Pengajuan tidak ditemukan'
      using errcode = 'P0002';
  end if;

  if v_app.tenant_id <> v_uid then
    raise exception 'Anda tidak berhak menarik pengajuan ini'
      using errcode = '42501';
  end if;

  if v_app.status <> 'submitted' then
    raise exception 'Hanya pengajuan berstatus Menunggu Review yang dapat ditarik'
      using errcode = 'P0001';
  end if;

  update public.applications
     set status = 'withdrawn'
   where id = p_application_id
  returning * into v_app;

  return v_app;
end;
$$;

revoke all on function public.withdraw_application(uuid) from public, anon;
grant execute on function public.withdraw_application(uuid) to authenticated;

-- ------------------------------------------------------------
-- 3. cancel_reservation
-- Ketua membatalkan reservasi awaiting_payment / payment_review.
-- Jika berasal dari slot dibuka ulang, booth menjadi Ditutup.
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
  perform 1 from public.events where id = v_event_id for update;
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
-- 4. mark_resigned
-- Ketua menandai tenant Terkonfirmasi mengundurkan diri.
-- Mulai H-1 WIB -> booth Ditutup; sebelum H-1 WIB -> booth
-- dibuka ulang hingga H-2 pukul 23:59:59 WIB.
-- ------------------------------------------------------------
create or replace function public.mark_resigned(
  p_application_id uuid,
  p_reason text default null
)
returns public.applications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid          uuid;
  v_event_id     uuid;
  v_booth_id     uuid;
  v_event        public.events;
  v_app          public.applications;
  v_today_wib    date;
  v_closes_booth boolean;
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
    raise exception 'Hanya Ketua acara yang boleh menandai pengunduran diri tenant'
      using errcode = '42501';
  end if;

  select *
    into v_event
    from public.events
   where id = v_event_id
     for update;

  perform 1
    from public.booths
   where id = v_booth_id
     for update;

  select *
    into v_app
    from public.applications
   where id = p_application_id
     for update;

  if v_event.status <> 'published' then
    raise exception 'Pengunduran diri hanya dapat dicatat pada acara berstatus Terbit'
      using errcode = 'P0001';
  end if;

  if v_app.status <> 'confirmed' then
    raise exception 'Hanya reservasi Terkonfirmasi yang dapat ditandai Mengundurkan Diri'
      using errcode = 'P0001';
  end if;

  v_today_wib := (now() at time zone 'Asia/Jakarta')::date;

  if v_today_wib >= (v_event.start_date - 1) then
    v_closes_booth := true;
    update public.booths
       set reopened_until = null
     where id = v_booth_id;
  else
    v_closes_booth := false;
    update public.booths
       set reopened_until = ((v_event.start_date - 2)::timestamp + time '23:59:59') at time zone 'Asia/Jakarta'
     where id = v_booth_id;
  end if;

  update public.applications
     set status        = 'resigned',
         closes_booth  = v_closes_booth,
         cancel_reason = nullif(trim(p_reason), '')
   where id = p_application_id
  returning * into v_app;

  return v_app;
end;
$$;

revoke all on function public.mark_resigned(uuid, text) from public, anon;
grant execute on function public.mark_resigned(uuid, text) to authenticated;

-- ------------------------------------------------------------
-- 5. cancel_event
-- Ketua membatalkan acara -> status cancelled; pengajuan
-- submitted/awaiting_payment dibatalkan, confirmed masuk
-- awaiting_refund, dan payment_review dibiarkan untuk dicek.
-- ------------------------------------------------------------
create or replace function public.cancel_event(
  p_event_id uuid,
  p_reason text
)
returns public.events
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid;
  v_event public.events;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  if not private.is_ketua(p_event_id) then
    raise exception 'Hanya Ketua acara yang boleh membatalkan acara'
      using errcode = '42501';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'Alasan pembatalan acara wajib diisi'
      using errcode = '22023';
  end if;

  -- Lock urutan kanonik: events -> booths -> applications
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

  perform 1
    from public.applications
   where event_id = p_event_id
     for update;

  if v_event.status not in ('draft', 'published') then
    raise exception 'Hanya acara berstatus Draf atau Terbit yang dapat dibatalkan'
      using errcode = 'P0001';
  end if;

  perform set_config('campusbooth.rpc_bypass', 'on', true);

  update public.events
     set status           = 'cancelled',
         cancelled_reason = trim(p_reason),
         cancelled_at     = now()
   where id = p_event_id
  returning * into v_event;

  update public.booths
     set reopened_until = null
   where event_id = p_event_id
     and reopened_until is not null;

  update public.applications
     set status        = 'cancelled',
         cancel_reason = 'Acara dibatalkan oleh panitia'
   where event_id = p_event_id
     and status in ('submitted', 'awaiting_payment');

  update public.applications
     set status = 'awaiting_refund'
   where event_id = p_event_id
     and status = 'confirmed';

  return v_event;
end;
$$;

revoke all on function public.cancel_event(uuid, text) from public, anon;
grant execute on function public.cancel_event(uuid, text) to authenticated;

-- ------------------------------------------------------------
-- 6. submit_refund_account
-- Tenant mengirim data rekening tujuan refund saat status
-- awaiting_refund.
-- ------------------------------------------------------------
create or replace function public.submit_refund_account(
  p_application_id uuid,
  p_bank text,
  p_account_no text,
  p_account_name text
)
returns public.applications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_app public.applications;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  select *
    into v_app
    from public.applications
   where id = p_application_id
     for update;

  if not found then
    raise exception 'Pengajuan tidak ditemukan'
      using errcode = 'P0002';
  end if;

  if v_app.tenant_id <> v_uid then
    raise exception 'Anda tidak berhak mengisi rekening refund untuk pengajuan ini'
      using errcode = '42501';
  end if;

  if v_app.status <> 'awaiting_refund' then
    raise exception 'Data rekening refund hanya dapat dikirim saat status Menunggu Refund'
      using errcode = 'P0001';
  end if;

  if nullif(trim(p_bank), '') is null
     or nullif(trim(p_account_no), '') is null
     or nullif(trim(p_account_name), '') is null then
    raise exception 'Nama bank, nomor rekening, dan nama pemilik rekening wajib diisi'
      using errcode = '22023';
  end if;

  update public.applications
     set refund_bank         = trim(p_bank),
         refund_account_no   = trim(p_account_no),
         refund_account_name = trim(p_account_name)
   where id = p_application_id
  returning * into v_app;

  return v_app;
end;
$$;

revoke all on function public.submit_refund_account(uuid, text, text, text) from public, anon;
grant execute on function public.submit_refund_account(uuid, text, text, text) to authenticated;

-- ------------------------------------------------------------
-- 7. complete_refund
-- Ketua menyelesaikan refund dengan mengunggah path bukti refund.
-- ------------------------------------------------------------
create or replace function public.complete_refund(
  p_application_id uuid,
  p_proof_path text
)
returns public.applications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid;
  v_event_id uuid;
  v_app      public.applications;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  select a.event_id
    into v_event_id
    from public.applications a
   where a.id = p_application_id;

  if not found then
    raise exception 'Pengajuan tidak ditemukan'
      using errcode = 'P0002';
  end if;

  if not private.is_ketua(v_event_id) then
    raise exception 'Hanya Ketua acara yang boleh menyelesaikan refund'
      using errcode = '42501';
  end if;

  perform 1 from public.events where id = v_event_id for update;

  select *
    into v_app
    from public.applications
   where id = p_application_id
     for update;

  if v_app.status <> 'awaiting_refund' then
    raise exception 'Hanya pengajuan berstatus Menunggu Refund yang dapat diselesaikan'
      using errcode = 'P0001';
  end if;

  if nullif(trim(p_proof_path), '') is null then
    raise exception 'File bukti transfer refund wajib diunggah'
      using errcode = '22023';
  end if;

  if nullif(trim(v_app.refund_bank), '') is null
     or nullif(trim(v_app.refund_account_no), '') is null
     or nullif(trim(v_app.refund_account_name), '') is null then
    raise exception 'Data rekening tujuan refund belum diisi oleh tenant'
      using errcode = 'P0001';
  end if;

  update public.applications
     set refund_proof_path = trim(p_proof_path),
         refunded_at       = now(),
         status            = 'refunded'
   where id = p_application_id
  returning * into v_app;

  return v_app;
end;
$$;

revoke all on function public.complete_refund(uuid, text) from public, anon;
grant execute on function public.complete_refund(uuid, text) to authenticated;

-- ------------------------------------------------------------
-- 8. finish_event
-- Ketua menandai acara Terbit menjadi Selesai.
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
-- 9. save_booth_design
-- Tenant menyimpan kustomisasi booth Terkonfirmasi sampai H-1 WIB.
-- ------------------------------------------------------------
create or replace function public.save_booth_design(
  p_application_id uuid,
  p_template text,
  p_color text,
  p_logo_path text default null,
  p_sign_text text default null
)
returns public.booth_designs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid;
  v_event_id  uuid;
  v_event     public.events;
  v_app       public.applications;
  v_sign_text text;
  v_design    public.booth_designs;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  select a.event_id
    into v_event_id
    from public.applications a
   where a.id = p_application_id;

  if not found then
    raise exception 'Pengajuan tidak ditemukan'
      using errcode = 'P0002';
  end if;

  select *
    into v_event
    from public.events
   where id = v_event_id
     for update;

  select *
    into v_app
    from public.applications
   where id = p_application_id
     for update;

  if v_app.tenant_id <> v_uid then
    raise exception 'Anda tidak berhak mengubah desain booth ini'
      using errcode = '42501';
  end if;

  if v_event.status <> 'published' then
    raise exception 'Desain booth hanya dapat diubah saat acara berstatus Terbit'
      using errcode = 'P0001';
  end if;

  if v_app.status <> 'confirmed' then
    raise exception 'Kustomisasi booth hanya tersedia untuk reservasi Terkonfirmasi'
      using errcode = 'P0001';
  end if;

  if (now() at time zone 'Asia/Jakarta')::date > (v_event.start_date - 1) then
    raise exception 'Kustomisasi booth hanya dapat diubah sampai H-1 acara (WIB)'
      using errcode = 'P0001';
  end if;

  if p_template is null or p_template not in ('tenda', 'meja', 'gerobak') then
    raise exception 'Template booth harus salah satu dari tenda, meja, atau gerobak'
      using errcode = '22023';
  end if;

  if nullif(trim(p_color), '') is null then
    raise exception 'Warna booth wajib dipilih'
      using errcode = '22023';
  end if;

  v_sign_text := nullif(trim(p_sign_text), '');
  if v_sign_text is not null and char_length(v_sign_text) > 30 then
    raise exception 'Teks papan nama booth maksimal 30 karakter'
      using errcode = '22023';
  end if;

  insert into public.booth_designs (
    application_id,
    template,
    color,
    logo_path,
    sign_text,
    reset_by,
    reset_reason,
    reset_at
  )
  values (
    p_application_id,
    p_template,
    trim(p_color),
    nullif(trim(p_logo_path), ''),
    v_sign_text,
    null,
    null,
    null
  )
  on conflict (application_id) do update
    set template     = excluded.template,
        color        = excluded.color,
        logo_path    = excluded.logo_path,
        sign_text    = excluded.sign_text,
        reset_by     = null,
        reset_reason = null,
        reset_at     = null
  returning * into v_design;

  return v_design;
end;
$$;

revoke all on function public.save_booth_design(uuid, text, text, text, text) from public, anon;
grant execute on function public.save_booth_design(uuid, text, text, text, text) to authenticated;

-- ------------------------------------------------------------
-- 10. reset_booth_design
-- Moderasi Ketua: mereset desain booth Terkonfirmasi ke bawaan.
-- ------------------------------------------------------------
create or replace function public.reset_booth_design(
  p_application_id uuid,
  p_reason text
)
returns public.booth_designs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid;
  v_event_id uuid;
  v_app      public.applications;
  v_design   public.booth_designs;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  select a.event_id
    into v_event_id
    from public.applications a
   where a.id = p_application_id;

  if not found then
    raise exception 'Pengajuan tidak ditemukan'
      using errcode = 'P0002';
  end if;

  if not private.is_ketua(v_event_id) then
    raise exception 'Hanya Ketua acara yang boleh mereset desain booth'
      using errcode = '42501';
  end if;

  perform 1 from public.events where id = v_event_id for update;

  select *
    into v_app
    from public.applications
   where id = p_application_id
     for update;

  if v_app.status <> 'confirmed' then
    raise exception 'Reset desain hanya berlaku untuk reservasi Terkonfirmasi'
      using errcode = 'P0001';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'Alasan reset desain booth wajib diisi'
      using errcode = '22023';
  end if;

  insert into public.booth_designs (
    application_id,
    template,
    color,
    logo_path,
    sign_text,
    reset_by,
    reset_reason,
    reset_at
  )
  values (
    p_application_id,
    'tenda',
    'default',
    null,
    null,
    v_uid,
    trim(p_reason),
    now()
  )
  on conflict (application_id) do update
    set template     = excluded.template,
        color        = excluded.color,
        logo_path    = excluded.logo_path,
        sign_text    = excluded.sign_text,
        reset_by     = excluded.reset_by,
        reset_reason = excluded.reset_reason,
        reset_at     = excluded.reset_at
  returning * into v_design;

  return v_design;
end;
$$;

revoke all on function public.reset_booth_design(uuid, text) from public, anon;
grant execute on function public.reset_booth_design(uuid, text) to authenticated;

-- ------------------------------------------------------------
-- 11. save_evaluation
-- Ketua menyimpan evaluasi internal tenant setelah acara Selesai.
-- ------------------------------------------------------------
create or replace function public.save_evaluation(
  p_application_id uuid,
  p_attendance text,
  p_cleanliness text,
  p_compliance text,
  p_incident text default null,
  p_follow_up text default null
)
returns public.tenant_evaluations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid;
  v_event_id uuid;
  v_event    public.events;
  v_app      public.applications;
  v_eval     public.tenant_evaluations;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  select a.event_id
    into v_event_id
    from public.applications a
   where a.id = p_application_id;

  if not found then
    raise exception 'Pengajuan tidak ditemukan'
      using errcode = 'P0002';
  end if;

  if not private.is_ketua(v_event_id) then
    raise exception 'Hanya Ketua acara yang boleh mengisi evaluasi tenant'
      using errcode = '42501';
  end if;

  select *
    into v_event
    from public.events
   where id = v_event_id
     for update;

  select *
    into v_app
    from public.applications
   where id = p_application_id
     for update;

  if v_event.status <> 'finished' then
    raise exception 'Evaluasi tenant hanya dapat diisi setelah acara berstatus Selesai'
      using errcode = 'P0001';
  end if;

  if v_app.status not in ('confirmed', 'resigned') then
    raise exception 'Evaluasi hanya berlaku untuk tenant berstatus Terkonfirmasi atau Mengundurkan Diri'
      using errcode = 'P0001';
  end if;

  if p_attendance is null or p_attendance not in ('hadir', 'terlambat', 'tidak_hadir') then
    raise exception 'Nilai kehadiran harus salah satu dari hadir, terlambat, atau tidak_hadir'
      using errcode = '22023';
  end if;

  if p_cleanliness is null or p_cleanliness not in ('baik', 'cukup', 'kurang') then
    raise exception 'Nilai kebersihan harus salah satu dari baik, cukup, atau kurang'
      using errcode = '22023';
  end if;

  if p_compliance is null or p_compliance not in ('baik', 'cukup', 'kurang') then
    raise exception 'Nilai kepatuhan harus salah satu dari baik, cukup, atau kurang'
      using errcode = '22023';
  end if;

  insert into public.tenant_evaluations (
    application_id,
    attendance,
    cleanliness,
    compliance,
    incident,
    follow_up,
    evaluated_by
  )
  values (
    p_application_id,
    p_attendance,
    p_cleanliness,
    p_compliance,
    nullif(trim(p_incident), ''),
    nullif(trim(p_follow_up), ''),
    v_uid
  )
  on conflict (application_id) do update
    set attendance   = excluded.attendance,
        cleanliness  = excluded.cleanliness,
        compliance   = excluded.compliance,
        incident     = excluded.incident,
        follow_up    = excluded.follow_up,
        evaluated_by = excluded.evaluated_by
  returning * into v_eval;

  return v_eval;
end;
$$;

revoke all on function public.save_evaluation(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.save_evaluation(uuid, text, text, text, text, text) to authenticated;

-- ------------------------------------------------------------
-- 12. restrict_tenant
-- Ketua membatasi tenant agar tidak dapat mengajukan di acara ini.
-- ------------------------------------------------------------
create or replace function public.restrict_tenant(
  p_event_id uuid,
  p_tenant_id uuid,
  p_reason text
)
returns public.event_restrictions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid         uuid;
  v_restriction public.event_restrictions;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  if not private.is_ketua(p_event_id) then
    raise exception 'Hanya Ketua acara yang boleh membatasi tenant'
      using errcode = '42501';
  end if;

  perform 1
    from public.events
   where id = p_event_id
     for update;

  if not found then
    raise exception 'Acara tidak ditemukan'
      using errcode = 'P0002';
  end if;

  if p_tenant_id is null then
    raise exception 'ID tenant wajib diisi'
      using errcode = '22023';
  end if;

  if p_tenant_id = v_uid then
    raise exception 'Ketua tidak dapat membatasi akunnya sendiri'
      using errcode = '22023';
  end if;

  if not exists (select 1 from public.profiles p where p.id = p_tenant_id) then
    raise exception 'Akun tenant tidak ditemukan'
      using errcode = 'P0002';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'Alasan pembatasan tenant wajib diisi'
      using errcode = '22023';
  end if;

  insert into public.event_restrictions (
    event_id,
    tenant_id,
    reason,
    restricted_by
  )
  values (
    p_event_id,
    p_tenant_id,
    trim(p_reason),
    v_uid
  )
  on conflict (event_id, tenant_id) do update
    set reason        = excluded.reason,
        restricted_by = excluded.restricted_by
  returning * into v_restriction;

  return v_restriction;
end;
$$;

revoke all on function public.restrict_tenant(uuid, uuid, text) from public, anon;
grant execute on function public.restrict_tenant(uuid, uuid, text) to authenticated;

-- ------------------------------------------------------------
-- 13. unrestrict_tenant
-- Ketua mencabut pembatasan tenant pada acara ini.
-- ------------------------------------------------------------
create or replace function public.unrestrict_tenant(
  p_event_id uuid,
  p_tenant_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  if not private.is_ketua(p_event_id) then
    raise exception 'Hanya Ketua acara yang boleh mencabut pembatasan tenant'
      using errcode = '42501';
  end if;

  perform 1
    from public.events
   where id = p_event_id
     for update;

  if not found then
    raise exception 'Acara tidak ditemukan'
      using errcode = 'P0002';
  end if;

  delete from public.event_restrictions
   where event_id = p_event_id
     and tenant_id = p_tenant_id;

  return found;
end;
$$;

revoke all on function public.unrestrict_tenant(uuid, uuid) from public, anon;
grant execute on function public.unrestrict_tenant(uuid, uuid) to authenticated;
