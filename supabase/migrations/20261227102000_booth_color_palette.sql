-- ============================================================
-- Migrasi: warna booth memakai kunci palet, bukan hex bebas
-- (kontrak data 9.6). Daftar kunci harus sama dengan lib/palet.js.
-- Aman dijalankan ulang.
-- ============================================================

create or replace function private.is_booth_color(p_color text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_color in (
    'cokelat', 'merah', 'oranye', 'kuning', 'hijau',
    'toska', 'biru', 'ungu', 'emas', 'marun'
  );
$$;

revoke all on function private.is_booth_color(text) from public, anon, authenticated;

-- Data lama: hex palet jadi kuncinya, warna lain jadi bawaan. Trigger updated_at
-- dimatikan sebentar supaya waktu "Diubah ... lalu" milik tenant tidak bergeser.
alter table public.booth_designs disable trigger booth_designs_set_updated_at;

update public.booth_designs
   set color = case lower(color)
                 when '#8f6d3f' then 'cokelat'
                 when '#d94b4b' then 'merah'
                 when '#e86a28' then 'oranye'
                 when '#df9f1f' then 'kuning'
                 when '#2f945a' then 'hijau'
                 when '#238380' then 'toska'
                 when '#3366cc' then 'biru'
                 when '#8656c8' then 'ungu'
                 when '#c9a97a' then 'emas'
                 when '#8b3a3a' then 'marun'
                 else 'default'
               end
 where color is not null
   and color <> 'default'
   and not private.is_booth_color(color);

alter table public.booth_designs enable trigger booth_designs_set_updated_at;

-- 'default' hanya dipakai reset_booth_design.
alter table public.booth_designs drop constraint if exists booth_designs_color_palette;
alter table public.booth_designs
  add constraint booth_designs_color_palette
  check (
    color is null
    or color in (
      'default', 'cokelat', 'merah', 'oranye', 'kuning', 'hijau',
      'toska', 'biru', 'ungu', 'emas', 'marun'
    )
  );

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

  if not private.is_booth_color(trim(p_color)) then
    raise exception 'Warna booth harus dipilih dari palet yang tersedia'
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
