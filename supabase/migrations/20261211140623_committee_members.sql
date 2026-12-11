-- Migrasi 10 : Ketua mengelola panitia acara (fitur 3)
-- add_committee_member, update_committee_permissions, remove_committee_member

-- ------------------------------------------------------------
-- Tambah panitia lewat email akun yang SUDAH terdaftar
-- ------------------------------------------------------------
create or replace function public.add_committee_member(
  p_event_id uuid,
  p_email text,
  p_can_edit_map boolean default false,
  p_can_verify boolean default false
)
returns public.event_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_event  public.events;
  v_target uuid;
  v_row    public.event_members;
begin
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu' using errcode = '42501';
  end if;

  if not private.is_ketua(p_event_id) then
    raise exception 'Hanya Ketua acara yang boleh menambahkan panitia' using errcode = '42501';
  end if;

  select * into v_event from public.events where id = p_event_id;
  if v_event.status in ('finished', 'cancelled') then
    raise exception 'Panitia tidak bisa ditambahkan pada acara yang sudah selesai atau dibatalkan'
      using errcode = 'P0001';
  end if;

  if not coalesce(p_can_edit_map, false) and not coalesce(p_can_verify, false) then
    raise exception 'Pilih minimal satu izin: edit denah atau verifikasi pembayaran' using errcode = '22023';
  end if;

  select u.id into v_target
    from auth.users u
   where lower(u.email) = lower(trim(p_email));

  if v_target is null then
    raise exception 'Akun dengan email % belum terdaftar. Minta yang bersangkutan membuat akun dulu.', trim(p_email)
      using errcode = 'P0002';
  end if;

  if exists (select 1 from public.event_members where event_id = p_event_id and user_id = v_target) then
    raise exception 'Akun ini sudah menjadi panitia acara ini' using errcode = '23505';
  end if;

  -- Cegah konflik kepentingan: tenant yang sedang mengajukan booth tidak boleh jadi panitia
  if exists (
    select 1 from public.applications a
     where a.event_id = p_event_id
       and a.tenant_id = v_target
       and a.status in ('submitted', 'awaiting_payment', 'payment_review', 'confirmed')
  ) then
    raise exception 'Akun ini punya pengajuan booth aktif di acara ini, jadi tidak bisa menjadi panitia'
      using errcode = 'P0001';
  end if;

  insert into public.event_members (event_id, user_id, role, can_edit_map, can_verify_payment, added_by)
  values (p_event_id, v_target, 'panitia', coalesce(p_can_edit_map, false), coalesce(p_can_verify, false), v_uid)
  returning * into v_row;

  return v_row;
end;
$$;

-- ------------------------------------------------------------
-- Ubah izin panitia (bukan Ketua)
-- ------------------------------------------------------------
create or replace function public.update_committee_permissions(
  p_event_id uuid,
  p_user_id uuid,
  p_can_edit_map boolean,
  p_can_verify boolean
)
returns public.event_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.event_members;
begin
  if auth.uid() is null then
    raise exception 'Anda harus login terlebih dahulu' using errcode = '42501';
  end if;

  if not private.is_ketua(p_event_id) then
    raise exception 'Hanya Ketua acara yang boleh mengubah izin panitia' using errcode = '42501';
  end if;

  if not coalesce(p_can_edit_map, false) and not coalesce(p_can_verify, false) then
    raise exception 'Pilih minimal satu izin. Untuk mencabut semua izin, hapus panitia dari acara.'
      using errcode = '22023';
  end if;

  update public.event_members
     set can_edit_map = coalesce(p_can_edit_map, false),
         can_verify_payment = coalesce(p_can_verify, false)
   where event_id = p_event_id
     and user_id = p_user_id
     and role = 'panitia'
  returning * into v_row;

  if not found then
    raise exception 'Panitia tidak ditemukan di acara ini' using errcode = 'P0002';
  end if;

  return v_row;
end;
$$;

-- ------------------------------------------------------------
-- Hapus panitia dari acara (Ketua tidak bisa dihapus)
-- ------------------------------------------------------------
create or replace function public.remove_committee_member(
  p_event_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Anda harus login terlebih dahulu' using errcode = '42501';
  end if;

  if not private.is_ketua(p_event_id) then
    raise exception 'Hanya Ketua acara yang boleh menghapus panitia' using errcode = '42501';
  end if;

  delete from public.event_members
   where event_id = p_event_id
     and user_id = p_user_id
     and role = 'panitia';

  if not found then
    raise exception 'Panitia tidak ditemukan di acara ini (Ketua tidak bisa dihapus)' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.add_committee_member(uuid, text, boolean, boolean) from public, anon;
revoke all on function public.update_committee_permissions(uuid, uuid, boolean, boolean) from public, anon;
revoke all on function public.remove_committee_member(uuid, uuid) from public, anon;
grant execute on function public.add_committee_member(uuid, text, boolean, boolean) to authenticated;
grant execute on function public.update_committee_permissions(uuid, uuid, boolean, boolean) to authenticated;
grant execute on function public.remove_committee_member(uuid, uuid) to authenticated;