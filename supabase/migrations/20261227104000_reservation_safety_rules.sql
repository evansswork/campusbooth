-- ============================================================
-- Migrasi: pengaman reservasi dan data tenant
--   1. finish_event menolak bila masih ada pengajuan Menunggu Review
--   2. Slug terkunci sejak acara pertama kali terbit
--   3. Alasan wajib saat menolak pengajuan dan membatalkan reservasi
--   4. Data reset desain booth tidak terbaca pengunjung
--   5. Bukti bayar dan bukti refund harus benar-benar ada di Storage
-- Tidak mengubah data, tabel, kolom, maupun parameter RPC. Aman dijalankan ulang.
-- ============================================================

-- ------------------------------------------------------------
-- 1. finish_event
-- Pengajuan hanya bisa disetujui atau ditolak saat acara Terbit, jadi yang
-- tertinggal akan menggantung selamanya setelah acara Selesai.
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
  v_review int;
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

  select count(*)
    into v_review
    from public.applications a
   where a.event_id = p_event_id
     and a.status = 'submitted';

  if v_review > 0 then
    raise exception 'Acara belum bisa ditandai Selesai. Masih ada % pengajuan yang menunggu review. Setujui atau tolak lebih dulu', v_review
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
-- 2. Kunci slug
-- Fungsi trigger events_guard_locked_columns. Kunci denah, lahan, dan tanggal
-- tidak berubah. Service role (auth.uid() null) tetap boleh untuk perbaikan data.
-- ------------------------------------------------------------
create or replace function private.guard_event_locked_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if old.first_published_at is not null and new.slug is distinct from old.slug then
    raise exception 'Slug acara tidak bisa diubah karena acara sudah pernah diterbitkan'
      using errcode = 'P0001';
  end if;

  if old.first_approved_at is null then
    return new;
  end if;

  if new.map_image_path is distinct from old.map_image_path
     or new.map_width_px is distinct from old.map_width_px
     or new.map_height_px is distinct from old.map_height_px
     or new.area_width_m is distinct from old.area_width_m
     or new.area_length_m is distinct from old.area_length_m then
    raise exception 'Gambar denah dan ukuran lahan sudah terkunci sejak persetujuan pertama'
      using errcode = 'P0001';
  end if;

  if new.start_date is distinct from old.start_date
     or new.end_date is distinct from old.end_date then
    raise exception 'Tanggal acara sudah terkunci sejak persetujuan pertama'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function private.guard_event_locked_columns() from public, anon, authenticated;

-- ------------------------------------------------------------
-- 3. Alasan wajib
-- ------------------------------------------------------------
create or replace function public.reject_application(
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
  v_event    public.events;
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
    raise exception 'Hanya Ketua acara yang boleh menolak pengajuan'
      using errcode = '42501';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'Alasan penolakan pengajuan wajib diisi'
      using errcode = '22023';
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

  if v_event.status <> 'published' then
    raise exception 'Pengajuan hanya dapat ditolak saat acara berstatus Terbit'
      using errcode = 'P0001';
  end if;

  if v_app.status <> 'submitted' then
    raise exception 'Hanya pengajuan berstatus Menunggu Review yang dapat ditolak'
      using errcode = 'P0001';
  end if;

  update public.applications
     set status          = 'rejected',
         rejected_reason = trim(p_reason),
         decided_by      = v_uid,
         decided_at      = now()
   where id = p_application_id
  returning * into v_app;

  return v_app;
end;
$$;

revoke all on function public.reject_application(uuid, text) from public, anon;
grant execute on function public.reject_application(uuid, text) to authenticated;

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

  if nullif(trim(p_reason), '') is null then
    raise exception 'Alasan pembatalan reservasi wajib diisi'
      using errcode = '22023';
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
         cancel_reason = trim(p_reason),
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
         rejected_reason = trim(p_reason),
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
-- 4. Data reset desain booth
-- Pengunjung anonim kehilangan ketiga kolom reset. Untuk akun login, baris yang
-- sedang direset hanya terbaca pemilik, panitia acara, dan Superadmin. Denah publik
-- tidak terpengaruh karena membaca public_booth_status.
-- ------------------------------------------------------------
revoke select on public.booth_designs from anon;
grant select (application_id, template, color, logo_path, sign_text, updated_at)
  on public.booth_designs to anon;

create or replace function private.can_read_design_reset(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.applications a
     where a.id = p_application_id
       and (
         a.tenant_id = (select auth.uid())
         or private.is_panitia(a.event_id)
         or private.is_superadmin()
       )
  );
$$;

revoke all on function private.can_read_design_reset(uuid) from public, anon;
grant execute on function private.can_read_design_reset(uuid) to authenticated;

drop policy if exists "booth_designs: baca untuk pengunjung, pemilik, panitia, dan superadmin" on public.booth_designs;
create policy "booth_designs: baca untuk pengunjung, pemilik, panitia, dan superadmin"
  on public.booth_designs for select
  to authenticated
  using (
    private.can_read_booth_design(application_id)
    and (reset_at is null or private.can_read_design_reset(application_id))
  );

-- ------------------------------------------------------------
-- 5. File bukti harus ada
-- Sebelumnya hanya pola path yang dicek, jadi path tanpa file bisa menghentikan
-- tenggat bayar atau menandai refund Selesai. security definer dibutuhkan untuk
-- membaca storage.objects.
-- ------------------------------------------------------------
create or replace function private.check_payment_proof_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
begin
  select a.event_id into v_event_id
    from public.applications a
   where a.id = new.application_id;

  if new.file_path !~ ('^' || v_event_id || '/' || new.application_id || '/[^/]+$') then
    raise exception 'Path bukti bayar tidak valid. Format: {event_id}/{application_id}/bukti-xxx.ext'
      using errcode = '22023';
  end if;

  -- Saat bukti hanya ditinjau (status berubah), filenya tidak dicek ulang.
  if (tg_op = 'INSERT' or new.file_path is distinct from old.file_path)
     and not exists (
       select 1
         from storage.objects o
        where o.bucket_id = 'bukti-bayar'
          and o.name = new.file_path
     ) then
    raise exception 'File bukti pembayaran tidak ditemukan. Unggah ulang file lalu coba lagi'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

create or replace function private.check_application_paths()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.proposal_path is distinct from old.proposal_path)
     and new.proposal_path !~ ('^' || new.event_id || '/' || new.tenant_id || '/[^/]+\.pdf$') then
    raise exception 'Path proposal tidak valid. Format: {event_id}/{tenant_id}/proposal-xxx.pdf'
      using errcode = '22023';
  end if;

  if new.refund_proof_path is not null
     and (tg_op = 'INSERT' or new.refund_proof_path is distinct from old.refund_proof_path)
     and new.refund_proof_path !~ ('^' || new.event_id || '/' || new.id || '/[^/]+$') then
    raise exception 'Path bukti refund tidak valid. Format: {event_id}/{application_id}/refund-xxx.ext'
      using errcode = '22023';
  end if;

  if new.refund_proof_path is not null
     and (tg_op = 'INSERT' or new.refund_proof_path is distinct from old.refund_proof_path)
     and not exists (
       select 1
         from storage.objects o
        where o.bucket_id = 'bukti-refund'
          and o.name = new.refund_proof_path
     ) then
    raise exception 'File bukti refund tidak ditemukan. Unggah ulang file lalu coba lagi'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function private.check_payment_proof_path() from public, anon, authenticated;
revoke all on function private.check_application_paths() from public, anon, authenticated;
