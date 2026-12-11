-- ============================================================
-- Migrasi Evan: policy Storage untuk 6 bucket + cek path file
-- Fitur Doc: 5, 7, 11, 13, 16, 20 (file denah, proposal, bukti bayar,
-- bukti refund, logo booth, TTD/cap acara)
--
-- Aturan path (folder pertama selalu event_id):
--   denah          {event_id}/denah-{timestamp}.{ext}
--   proposal       {event_id}/{tenant_id}/proposal-{timestamp}.pdf
--   bukti-bayar    {event_id}/{application_id}/bukti-{timestamp}.{ext}
--   bukti-refund   {event_id}/{application_id}/refund-{timestamp}.{ext}
--   booth-assets   {event_id}/{application_id}/logo-{timestamp}.{ext}
--   dokumen-acara  {event_id}/ttd.{png|jpg}  dan  {event_id}/cap.{png|jpg}
-- ============================================================

-- ------------------------------------------------------------
-- 1. Pembantu: ambil uuid dari folder path tanpa error
-- ------------------------------------------------------------
create or replace function private.uuid_or_null(p_text text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p_text::uuid;
exception when others then
  return null;
end;
$$;

create or replace function private.folder_uuid(p_name text, p_index int)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select private.uuid_or_null((storage.foldername(p_name))[p_index]);
$$;

-- ------------------------------------------------------------
-- 2. Pembantu izin per bucket (security definer, cek auth.uid())
-- ------------------------------------------------------------

-- denah: Ketua / panitia edit denah, hanya selama acara masih Draf
create or replace function private.can_write_map_file(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.punya_izin(p_event_id, 'edit_denah')
     and exists (
       select 1 from public.events e
        where e.id = p_event_id and e.status = 'draft'
     );
$$;

-- proposal: tenant mengunggah ke foldernya sendiri saat acara Terbit
create or replace function private.can_upload_proposal(p_event_id uuid, p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_owner = (select auth.uid())
     and exists (
       select 1 from public.events e
        where e.id = p_event_id and e.status = 'published'
     );
$$;

-- proposal: pemilik, Ketua acara, Superadmin
create or replace function private.can_read_proposal(p_event_id uuid, p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_owner = (select auth.uid())
      or private.is_ketua(p_event_id)
      or private.is_superadmin();
$$;

-- bukti-bayar: tenant pemilik saat Menunggu Pembayaran
create or replace function private.can_upload_payment_file(p_event_id uuid, p_app_id uuid)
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
     where a.id = p_app_id
       and a.event_id = p_event_id
       and a.tenant_id = (select auth.uid())
       and a.status = 'awaiting_payment'
       and e.status = 'published'
  );
$$;

-- bukti-bayar: pemilik, Ketua / panitia verifikasi, Superadmin
create or replace function private.can_read_payment_file(p_event_id uuid, p_app_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.applications a
     where a.id = p_app_id
       and a.event_id = p_event_id
       and (
         a.tenant_id = (select auth.uid())
         or private.punya_izin(p_event_id, 'verifikasi')
         or private.is_superadmin()
       )
  );
$$;

-- bukti-refund: Ketua mengunggah saat Menunggu Refund
create or replace function private.can_upload_refund_file(p_event_id uuid, p_app_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_ketua(p_event_id)
     and exists (
       select 1 from public.applications a
        where a.id = p_app_id
          and a.event_id = p_event_id
          and a.status = 'awaiting_refund'
     );
$$;

-- bukti-refund: pemilik, Ketua, Superadmin
create or replace function private.can_read_refund_file(p_event_id uuid, p_app_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.applications a
     where a.id = p_app_id
       and a.event_id = p_event_id
       and (
         a.tenant_id = (select auth.uid())
         or private.is_ketua(p_event_id)
         or private.is_superadmin()
       )
  );
$$;

-- booth-assets: tenant pemilik reservasi Terkonfirmasi, sampai H-1 (WIB)
create or replace function private.can_write_booth_asset(p_event_id uuid, p_app_id uuid)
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
     where a.id = p_app_id
       and a.event_id = p_event_id
       and a.tenant_id = (select auth.uid())
       and a.status = 'confirmed'
       and e.status = 'published'
       and (now() at time zone 'Asia/Jakarta')::date <= e.start_date - 1
  );
$$;

revoke all on function private.uuid_or_null(text) from public, anon;
revoke all on function private.folder_uuid(text, int) from public, anon;
revoke all on function private.can_write_map_file(uuid) from public, anon;
revoke all on function private.can_upload_proposal(uuid, uuid) from public, anon;
revoke all on function private.can_read_proposal(uuid, uuid) from public, anon;
revoke all on function private.can_upload_payment_file(uuid, uuid) from public, anon;
revoke all on function private.can_read_payment_file(uuid, uuid) from public, anon;
revoke all on function private.can_upload_refund_file(uuid, uuid) from public, anon;
revoke all on function private.can_read_refund_file(uuid, uuid) from public, anon;
revoke all on function private.can_write_booth_asset(uuid, uuid) from public, anon;

grant execute on function private.uuid_or_null(text) to authenticated;
grant execute on function private.folder_uuid(text, int) to authenticated;
grant execute on function private.can_write_map_file(uuid) to authenticated;
grant execute on function private.can_upload_proposal(uuid, uuid) to authenticated;
grant execute on function private.can_read_proposal(uuid, uuid) to authenticated;
grant execute on function private.can_upload_payment_file(uuid, uuid) to authenticated;
grant execute on function private.can_read_payment_file(uuid, uuid) to authenticated;
grant execute on function private.can_upload_refund_file(uuid, uuid) to authenticated;
grant execute on function private.can_read_refund_file(uuid, uuid) to authenticated;
grant execute on function private.can_write_booth_asset(uuid, uuid) to authenticated;

-- ------------------------------------------------------------
-- 3. Policy storage.objects
-- Bucket publik (denah, booth-assets) dibaca pengunjung lewat URL
-- publik, jadi policy SELECT di bawah hanya untuk unggah ulang (upsert).
-- ------------------------------------------------------------

-- denah
create policy "denah: tulis oleh editor denah saat draf"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'denah' and private.can_write_map_file(private.folder_uuid(name, 1)));
create policy "denah: baca oleh editor denah"
  on storage.objects for select to authenticated
  using (bucket_id = 'denah' and private.punya_izin(private.folder_uuid(name, 1), 'edit_denah'));
create policy "denah: ubah oleh editor denah saat draf"
  on storage.objects for update to authenticated
  using (bucket_id = 'denah' and private.can_write_map_file(private.folder_uuid(name, 1)))
  with check (bucket_id = 'denah' and private.can_write_map_file(private.folder_uuid(name, 1)));
create policy "denah: hapus oleh editor denah saat draf"
  on storage.objects for delete to authenticated
  using (bucket_id = 'denah' and private.can_write_map_file(private.folder_uuid(name, 1)));

-- proposal (nama file baru per unggahan, tanpa update/delete)
create policy "proposal: unggah oleh tenant ke foldernya"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'proposal'
    and private.can_upload_proposal(private.folder_uuid(name, 1), private.folder_uuid(name, 2))
  );
create policy "proposal: baca oleh pemilik, ketua, superadmin"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'proposal'
    and private.can_read_proposal(private.folder_uuid(name, 1), private.folder_uuid(name, 2))
  );

-- bukti-bayar (nama file baru per unggahan, riwayat tetap ada)
create policy "bukti-bayar: unggah oleh tenant saat menunggu pembayaran"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'bukti-bayar'
    and private.can_upload_payment_file(private.folder_uuid(name, 1), private.folder_uuid(name, 2))
  );
create policy "bukti-bayar: baca oleh pemilik, verifikator, superadmin"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'bukti-bayar'
    and private.can_read_payment_file(private.folder_uuid(name, 1), private.folder_uuid(name, 2))
  );

-- bukti-refund
create policy "bukti-refund: unggah oleh ketua saat menunggu refund"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'bukti-refund'
    and private.can_upload_refund_file(private.folder_uuid(name, 1), private.folder_uuid(name, 2))
  );
create policy "bukti-refund: baca oleh pemilik, ketua, superadmin"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'bukti-refund'
    and private.can_read_refund_file(private.folder_uuid(name, 1), private.folder_uuid(name, 2))
  );

-- booth-assets (logo booth, fitur 20)
create policy "booth-assets: unggah oleh tenant sampai H-1"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'booth-assets'
    and private.can_write_booth_asset(private.folder_uuid(name, 1), private.folder_uuid(name, 2))
  );
create policy "booth-assets: baca oleh tenant pemilik"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'booth-assets'
    and private.can_write_booth_asset(private.folder_uuid(name, 1), private.folder_uuid(name, 2))
  );
create policy "booth-assets: ubah oleh tenant sampai H-1"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'booth-assets'
    and private.can_write_booth_asset(private.folder_uuid(name, 1), private.folder_uuid(name, 2))
  )
  with check (
    bucket_id = 'booth-assets'
    and private.can_write_booth_asset(private.folder_uuid(name, 1), private.folder_uuid(name, 2))
  );
create policy "booth-assets: hapus oleh tenant sampai H-1 atau ketua"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'booth-assets'
    and (
      private.can_write_booth_asset(private.folder_uuid(name, 1), private.folder_uuid(name, 2))
      or private.is_ketua(private.folder_uuid(name, 1))
    )
  );

-- dokumen-acara (TTD & cap, hanya Ketua; route PDF membaca dengan secret key)
create policy "dokumen-acara: unggah oleh ketua"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'dokumen-acara'
    and private.is_ketua(private.folder_uuid(name, 1))
    and name ~ '^[0-9a-f-]{36}/(ttd|cap)\.(png|jpe?g)$'
  );
create policy "dokumen-acara: baca oleh ketua"
  on storage.objects for select to authenticated
  using (bucket_id = 'dokumen-acara' and private.is_ketua(private.folder_uuid(name, 1)));
create policy "dokumen-acara: ubah oleh ketua"
  on storage.objects for update to authenticated
  using (bucket_id = 'dokumen-acara' and private.is_ketua(private.folder_uuid(name, 1)))
  with check (
    bucket_id = 'dokumen-acara'
    and private.is_ketua(private.folder_uuid(name, 1))
    and name ~ '^[0-9a-f-]{36}/(ttd|cap)\.(png|jpe?g)$'
  );
create policy "dokumen-acara: hapus oleh ketua"
  on storage.objects for delete to authenticated
  using (bucket_id = 'dokumen-acara' and private.is_ketua(private.folder_uuid(name, 1)));

-- ------------------------------------------------------------
-- 4. Cek path file di tabel (supaya RPC tidak bisa diisi path milik orang lain)
-- ------------------------------------------------------------
create or replace function private.check_application_paths()
returns trigger
language plpgsql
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

  return new;
end;
$$;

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

  return new;
end;
$$;

create or replace function private.check_booth_design_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
begin
  if new.logo_path is null
     or (tg_op = 'UPDATE' and new.logo_path is not distinct from old.logo_path) then
    return new;
  end if;

  select a.event_id into v_event_id
    from public.applications a
   where a.id = new.application_id;

  if new.logo_path !~ ('^' || v_event_id || '/' || new.application_id || '/[^/]+$') then
    raise exception 'Path logo booth tidak valid. Format: {event_id}/{application_id}/logo-xxx.ext'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

create or replace function private.check_event_paths()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.map_image_path is not null
     and (tg_op = 'INSERT' or new.map_image_path is distinct from old.map_image_path)
     and new.map_image_path !~ ('^' || new.id || '/[^/]+$') then
    raise exception 'Path denah tidak valid. Format: {event_id}/denah-xxx.ext'
      using errcode = '22023';
  end if;

  if new.signature_path is not null
     and (tg_op = 'INSERT' or new.signature_path is distinct from old.signature_path)
     and new.signature_path !~ ('^' || new.id || '/ttd\.(png|jpe?g)$') then
    raise exception 'Path TTD tidak valid. Format: {event_id}/ttd.png'
      using errcode = '22023';
  end if;

  if new.stamp_path is not null
     and (tg_op = 'INSERT' or new.stamp_path is distinct from old.stamp_path)
     and new.stamp_path !~ ('^' || new.id || '/cap\.(png|jpe?g)$') then
    raise exception 'Path cap tidak valid. Format: {event_id}/cap.png'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function private.check_application_paths() from public, anon, authenticated;
revoke all on function private.check_payment_proof_path() from public, anon, authenticated;
revoke all on function private.check_booth_design_path() from public, anon, authenticated;
revoke all on function private.check_event_paths() from public, anon, authenticated;

create trigger applications_check_file_paths
  before insert or update on public.applications
  for each row execute function private.check_application_paths();

create trigger payment_proofs_check_file_path
  before insert or update on public.payment_proofs
  for each row execute function private.check_payment_proof_path();

create trigger booth_designs_check_file_path
  before insert or update on public.booth_designs
  for each row execute function private.check_booth_design_path();

create trigger events_check_file_paths
  before insert or update on public.events
  for each row execute function private.check_event_paths();