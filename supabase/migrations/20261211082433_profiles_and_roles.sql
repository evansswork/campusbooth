-- ============================================================
-- Migrasi 1 : profiles, trigger profil otomatis, fungsi peran
-- Fitur Doc: 1 (autentikasi), 2 (penunjukan Ketua)
-- ============================================================

-- Schema privat untuk fungsi pembantu. Tidak terekspos ke Data API.
create schema if not exists private;
grant usage on schema private to authenticated, anon;

-- ------------------------------------------------------------
-- Tabel profiles
-- ------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null,
  phone_wa    text,
  created_at  timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- User hanya bisa membaca dan mengubah profilnya sendiri.
-- (Policy agar panitia bisa membaca profil tenant ditambahkan Allan
--  setelah tabel applications ada.)
create policy "profiles: baca milik sendiri"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "profiles: ubah milik sendiri"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- ------------------------------------------------------------
-- Trigger: buat baris profiles otomatis saat akun baru dibuat
-- full_name diambil dari data saat daftar; kalau kosong, pakai
-- bagian depan email. user_metadata di sini hanya untuk nama tampil,
-- tidak pernah dipakai untuk otorisasi.
-- ------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone_wa)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(new.email, '@', 1)
    ),
    nullif(trim(new.raw_user_meta_data ->> 'phone_wa'), '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ------------------------------------------------------------
-- Fungsi peran (dibaca dari app_metadata, yang tidak bisa diubah user)
-- Dibaca langsung dari auth.users supaya perubahan peran langsung
-- berlaku tanpa menunggu token di-refresh.
-- ------------------------------------------------------------
create or replace function private.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select u.raw_app_meta_data ->> 'role' = 'superadmin'
       from auth.users u
      where u.id = (select auth.uid())),
    false
  );
$$;

create or replace function private.can_chair()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select coalesce((u.raw_app_meta_data ->> 'can_chair')::boolean, false)
       from auth.users u
      where u.id = (select auth.uid())),
    false
  );
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;
revoke all on function private.is_superadmin() from public;
revoke all on function private.can_chair() from public;
grant execute on function private.is_superadmin() to authenticated;
grant execute on function private.can_chair() to authenticated;