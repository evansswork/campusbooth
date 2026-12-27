-- ============================================================
-- Migrasi: booth_lock_status untuk editor denah
-- Panitia berizin edit denah tidak boleh membaca applications, tetapi
-- perlu tahu booth mana yang terkunci. Yang keluar hanya status dan
-- jumlah, tanpa nama atau data pengaju. Aman dijalankan ulang.
-- ============================================================
create or replace function public.booth_lock_status(p_event_id uuid)
returns table (
  booth_id          uuid,
  status            text,
  pending_count     int,
  design_updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.punya_izin(p_event_id, 'edit_denah') or private.is_superadmin()) then
    raise exception 'Anda tidak memiliki izin untuk melihat status booth acara ini'
      using errcode = '42501';
  end if;

  return query
  select b.id,
         s.status,
         (select count(*)::int
            from public.applications a
           where a.booth_id = b.id
             and a.status = 'submitted'),
         (select d.updated_at
            from public.applications a
            join public.booth_designs d on d.application_id = a.id
           where a.booth_id = b.id
             and a.status = 'confirmed'
           limit 1)
    from public.booths b
   cross join lateral private.get_booth_public_state(b.id) s
   where b.event_id = p_event_id;
end;
$$;

revoke all on function public.booth_lock_status(uuid) from public, anon;
grant execute on function public.booth_lock_status(uuid) to authenticated;
