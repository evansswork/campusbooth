-- ============================================================
-- Migrasi: pengaman data acara (trigger dan akses baca)
--   1. Jadwal pendaftaran tidak melewati akhir acara, slug aman untuk URL
--   2. Denah, lahan, dan tanggal terkunci sejak persetujuan pertama
--   3. Harga booth tidak bisa diakali lewat hapus lalu buat ulang
--   4. Acara Draf yang dibatalkan tidak tampil ke publik
--   5. Kolom sensitif events tidak terbaca pengunjung anonim
-- Aman dijalankan ulang.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Jadwal pendaftaran dan format slug
-- Buka < tutup sudah dijaga events_registration_window_valid. Memakai trigger,
-- bukan CHECK, supaya acara lama yang jadwalnya terlanjur salah tetap bisa
-- memperbarui kontak dan rekeningnya. Slug bisa di-UPDATE langsung, jadi dicek juga.
-- ------------------------------------------------------------
create or replace function private.check_event_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.slug is distinct from old.slug)
     and new.slug !~ '^[a-z0-9-]+$' then
    raise exception 'Slug acara hanya boleh berisi huruf kecil, angka, dan tanda hubung'
      using errcode = '22023';
  end if;

  if tg_op = 'UPDATE'
     and new.end_date = old.end_date
     and new.registration_opens_at = old.registration_opens_at
     and new.registration_closes_at = old.registration_closes_at then
    return new;
  end if;

  if new.registration_closes_at >= ((new.end_date + 1)::timestamp at time zone 'Asia/Jakarta') then
    raise exception 'Pendaftaran harus ditutup paling lambat di hari terakhir acara (WIB)'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function private.check_event_rules() from public, anon, authenticated;

drop trigger if exists events_check_rules on public.events;
create trigger events_check_rules
  before insert or update on public.events
  for each row execute function private.check_event_rules();

-- ------------------------------------------------------------
-- 2. Kunci denah, lahan, dan tanggal
-- UPDATE langsung ke events boleh untuk Ketua, jadi penguncian save_map saja
-- belum cukup. Service role (auth.uid() null) tetap boleh untuk perbaikan data.
-- ------------------------------------------------------------
create or replace function private.guard_event_locked_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.first_approved_at is null or auth.uid() is null then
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

drop trigger if exists events_guard_locked_columns on public.events;
create trigger events_guard_locked_columns
  before update on public.events
  for each row execute function private.guard_event_locked_columns();

-- ------------------------------------------------------------
-- 3. Kunci harga booth
-- save_map sudah menolak perubahan harga setelah acara pernah terbit, tetapi
-- bisa diakali dengan menghapus booth lalu membuatnya lagi dengan harga baru.
-- Karena itu booth tidak bisa dihapus lagi sejak acara pertama kali terbit.
-- Menghapus acaranya (cascade) dan service role tetap boleh.
-- ------------------------------------------------------------
create or replace function private.guard_booth_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and exists (
       select 1
         from public.events e
        where e.id = old.event_id
          and e.first_published_at is not null
     ) then
    raise exception 'Booth "%" tidak bisa dihapus karena acara sudah pernah diterbitkan', old.code
      using errcode = 'P0001';
  end if;

  return old;
end;
$$;

revoke all on function private.guard_booth_delete() from public, anon, authenticated;

drop trigger if exists booths_guard_delete on public.booths;
create trigger booths_guard_delete
  before delete on public.booths
  for each row execute function private.guard_booth_delete();

-- ------------------------------------------------------------
-- 4. Acara Draf yang dibatalkan tidak tampil ke publik
-- Acara Dibatalkan hanya publik kalau pernah terbit.
-- ------------------------------------------------------------
drop policy if exists "events: baca publik" on public.events;
create policy "events: baca publik"
  on public.events for select
  to anon
  using (
    status in ('published', 'finished')
    or (status = 'cancelled' and first_published_at is not null)
  );

drop policy if exists "events: baca untuk user login, panitia, dan superadmin" on public.events;
create policy "events: baca untuk user login, panitia, dan superadmin"
  on public.events for select
  to authenticated
  using (
    status in ('published', 'finished')
    or (status = 'cancelled' and first_published_at is not null)
    or private.is_panitia(id)
    or private.is_superadmin()
  );

drop policy if exists "booths: baca publik" on public.booths;
create policy "booths: baca publik"
  on public.booths for select
  to anon
  using (
    exists (
      select 1
        from public.events e
       where e.id = event_id
         and (
           e.status in ('published', 'finished')
           or (e.status = 'cancelled' and e.first_published_at is not null)
         )
    )
  );

drop policy if exists "booths: baca untuk user login, panitia, dan superadmin" on public.booths;
create policy "booths: baca untuk user login, panitia, dan superadmin"
  on public.booths for select
  to authenticated
  using (
    exists (
      select 1
        from public.events e
       where e.id = event_id
         and (
           e.status in ('published', 'finished')
           or (e.status = 'cancelled' and e.first_published_at is not null)
         )
    )
    or private.is_panitia(event_id)
    or private.is_superadmin()
  );

-- ------------------------------------------------------------
-- 5. Kolom events untuk pengunjung anonim
-- Tidak termasuk: rekening pembayaran, penandatangan, path TTD/cap, created_by,
-- dan kolom internal. Kolom baru di events tertutup sampai ditambahkan di sini.
-- ------------------------------------------------------------
revoke select on public.events from anon;
grant select (
  id, slug, name, description, location, start_date, end_date,
  registration_opens_at, registration_closes_at,
  contact_name, contact_whatsapp, contact_email, service_hours,
  map_image_path, map_width_px, map_height_px, area_width_m, area_length_m,
  status, first_published_at, cancelled_reason, cancelled_at
) on public.events to anon;
