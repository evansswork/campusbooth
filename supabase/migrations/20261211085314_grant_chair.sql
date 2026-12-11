-- Migrasi 3 : Superadmin menunjuk / mencabut Ketua (fitur 2)
-- Dipanggil dari halaman Superadmin: supabase.rpc('grant_chair', { p_email, p_grant })

create or replace function public.grant_chair(p_email text, p_grant boolean default true)
returns table (user_id uuid, email text, can_chair boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  -- Hanya Superadmin
  if not private.is_superadmin() then
    raise exception 'Hanya Superadmin yang boleh menunjuk Ketua'
      using errcode = '42501';
  end if;

  -- Akun harus sudah terdaftar
  select u.id into v_user_id
    from auth.users u
   where lower(u.email) = lower(trim(p_email));

  if v_user_id is null then
    raise exception 'Akun dengan email % belum terdaftar', p_email
      using errcode = 'P0002';
  end if;

  -- Simpan tanda di app_metadata (tidak bisa diubah user sendiri)
  update auth.users u
     set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb)
                             || jsonb_build_object('can_chair', p_grant)
   where u.id = v_user_id;

  return query
    select u.id,
           u.email::text,
           coalesce((u.raw_app_meta_data ->> 'can_chair')::boolean, false)
      from auth.users u
     where u.id = v_user_id;
end;
$$;

-- Pengunjung tanpa login tidak boleh memanggil; user login boleh memanggil,
-- tapi fungsi sendiri yang menolak kalau bukan Superadmin.
revoke all on function public.grant_chair(text, boolean) from public, anon;
grant execute on function public.grant_chair(text, boolean) to authenticated;