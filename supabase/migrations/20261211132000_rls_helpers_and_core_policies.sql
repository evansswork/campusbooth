-- ============================================================
-- Migrasi 6 : fungsi pembantu RLS, proteksi kolom sistem events,
--             dan policy RLS untuk events, event_members, booths
-- ============================================================

-- ------------------------------------------------------------
-- Fungsi pembantu RLS di schema private
-- ------------------------------------------------------------
create or replace function private.is_ketua(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.event_members em
     where em.event_id = p_event_id
       and em.user_id = (select auth.uid())
       and em.role = 'ketua'
  );
$$;

create or replace function private.punya_izin(p_event_id uuid, p_izin text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.event_members em
     where em.event_id = p_event_id
       and em.user_id = (select auth.uid())
       and (
         em.role = 'ketua'
         or (p_izin = 'edit_denah' and em.can_edit_map = true)
         or (p_izin = 'verifikasi' and em.can_verify_payment = true)
       )
  );
$$;

create or replace function private.is_panitia(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.event_members em
     where em.event_id = p_event_id
       and em.user_id = (select auth.uid())
  );
$$;

revoke all on function private.is_ketua(uuid) from public, anon;
revoke all on function private.punya_izin(uuid, text) from public, anon;
revoke all on function private.is_panitia(uuid) from public, anon;
grant execute on function private.is_ketua(uuid) to authenticated;
grant execute on function private.punya_izin(uuid, text) to authenticated;
grant execute on function private.is_panitia(uuid) to authenticated;

-- ------------------------------------------------------------
-- Trigger proteksi kolom sistem pada public.events
-- Ketua boleh UPDATE metadata acara langsung (kontak, info bayar,
-- TTD/cap, deskripsi, jadwal), tetapi kolom status & penguncian
-- hanya boleh berubah dari RPC (campusbooth.rpc_bypass = 'on')
-- atau service_role/postgres (auth.uid() is null).
-- ------------------------------------------------------------
create or replace function private.guard_event_system_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('campusbooth.rpc_bypass', true), '') = 'on'
     or auth.uid() is null then
    return new;
  end if;

  if new.status is distinct from old.status
     or new.first_published_at is distinct from old.first_published_at
     or new.first_approved_at is distinct from old.first_approved_at
     or new.map_version is distinct from old.map_version
     or new.cancelled_reason is distinct from old.cancelled_reason
     or new.cancelled_at is distinct from old.cancelled_at
     or new.created_by is distinct from old.created_by then
    raise exception 'Kolom sistem acara hanya boleh diubah melalui RPC'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger events_guard_system_columns
  before update on public.events
  for each row execute function private.guard_event_system_columns();

revoke all on function private.guard_event_system_columns() from public, anon, authenticated;

-- ------------------------------------------------------------
-- Policy RLS: public.events
-- Tidak ada INSERT/DELETE langsung (pembuatan acara lewat RPC).
-- ------------------------------------------------------------
create policy "events: baca publik"
  on public.events for select
  to anon
  using (status in ('published', 'finished', 'cancelled'));

create policy "events: baca untuk user login, panitia, dan superadmin"
  on public.events for select
  to authenticated
  using (
    status in ('published', 'finished', 'cancelled')
    or private.is_panitia(id)
    or private.is_superadmin()
  );

create policy "events: ubah metadata oleh ketua"
  on public.events for update
  to authenticated
  using (private.is_ketua(id))
  with check (private.is_ketua(id));

-- ------------------------------------------------------------
-- Policy RLS: public.event_members
-- Tidak ada INSERT/UPDATE/DELETE langsung (lewat RPC).
-- ------------------------------------------------------------
create policy "event_members: baca untuk anggota, panitia acara, dan superadmin"
  on public.event_members for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_panitia(event_id)
    or private.is_superadmin()
  );

-- ------------------------------------------------------------
-- Policy RLS: public.booths
-- Tidak ada INSERT/UPDATE/DELETE langsung (semua lewat RPC save_map).
-- ------------------------------------------------------------
create policy "booths: baca publik"
  on public.booths for select
  to anon
  using (
    exists (
      select 1
        from public.events e
       where e.id = event_id
         and e.status in ('published', 'finished', 'cancelled')
    )
  );

create policy "booths: baca untuk user login, panitia, dan superadmin"
  on public.booths for select
  to authenticated
  using (
    exists (
      select 1
        from public.events e
       where e.id = event_id
         and e.status in ('published', 'finished', 'cancelled')
    )
    or private.is_panitia(event_id)
    or private.is_superadmin()
  );
