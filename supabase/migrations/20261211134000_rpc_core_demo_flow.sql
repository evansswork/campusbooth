-- ============================================================
-- Migrasi 8 : RPC alur inti demo A2 (9 fungsi)
-- Fitur Doc: 4, 6, 7, 9, 10, 11, 12, 13
-- ============================================================

-- ------------------------------------------------------------
-- 1. create_event
-- Akun dengan tanda can_chair membuat acara baru (status draft)
-- dan otomatis tercatat sebagai ketua di public.event_members.
-- ------------------------------------------------------------
create or replace function public.create_event(
  p_slug text,
  p_name text,
  p_location text,
  p_start_date date,
  p_end_date date,
  p_registration_opens_at timestamptz,
  p_registration_closes_at timestamptz,
  p_description text default null,
  p_payment_bank text default null,
  p_payment_account_no text default null,
  p_payment_account_name text default null,
  p_payment_instructions text default null,
  p_contact_name text default null,
  p_contact_whatsapp text default null,
  p_contact_email text default null,
  p_service_hours text default null
)
returns public.events
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid;
  v_slug  text;
  v_event public.events;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  if not private.can_chair() then
    raise exception 'Hanya akun yang ditunjuk sebagai Ketua yang boleh membuat acara'
      using errcode = '42501';
  end if;

  v_slug := lower(trim(coalesce(p_slug, '')));
  if v_slug = '' or v_slug ~ '\s' then
    raise exception 'Slug acara wajib diisi dan tidak boleh mengandung spasi'
      using errcode = '22023';
  end if;

  if nullif(trim(p_name), '') is null then
    raise exception 'Nama acara wajib diisi'
      using errcode = '22023';
  end if;

  if nullif(trim(p_location), '') is null then
    raise exception 'Lokasi acara wajib diisi'
      using errcode = '22023';
  end if;

  if p_start_date is null or p_end_date is null or p_end_date < p_start_date then
    raise exception 'Tanggal selesai acara harus sama atau setelah tanggal mulai'
      using errcode = '22023';
  end if;

  if p_registration_opens_at is null
     or p_registration_closes_at is null
     or p_registration_closes_at <= p_registration_opens_at then
    raise exception 'Waktu tutup pendaftaran harus setelah waktu buka pendaftaran'
      using errcode = '22023';
  end if;

  if exists (select 1 from public.events e where e.slug = v_slug) then
    raise exception 'Slug acara "%" sudah digunakan', v_slug
      using errcode = '23505';
  end if;

  insert into public.events (
    slug,
    name,
    description,
    location,
    start_date,
    end_date,
    registration_opens_at,
    registration_closes_at,
    payment_bank,
    payment_account_no,
    payment_account_name,
    payment_instructions,
    contact_name,
    contact_whatsapp,
    contact_email,
    service_hours,
    status,
    created_by
  )
  values (
    v_slug,
    trim(p_name),
    nullif(trim(p_description), ''),
    trim(p_location),
    p_start_date,
    p_end_date,
    p_registration_opens_at,
    p_registration_closes_at,
    nullif(trim(p_payment_bank), ''),
    nullif(trim(p_payment_account_no), ''),
    nullif(trim(p_payment_account_name), ''),
    nullif(trim(p_payment_instructions), ''),
    nullif(trim(p_contact_name), ''),
    nullif(trim(p_contact_whatsapp), ''),
    nullif(trim(p_contact_email), ''),
    nullif(trim(p_service_hours), ''),
    'draft',
    v_uid
  )
  returning * into v_event;

  insert into public.event_members (
    event_id,
    user_id,
    role,
    can_edit_map,
    can_verify_payment,
    added_by
  )
  values (
    v_event.id,
    v_uid,
    'ketua',
    true,
    true,
    v_uid
  );

  return v_event;
end;
$$;

revoke all on function public.create_event(
  text, text, text, date, date, timestamptz, timestamptz,
  text, text, text, text, text, text, text, text, text
) from public, anon;
grant execute on function public.create_event(
  text, text, text, date, date, timestamptz, timestamptz,
  text, text, text, text, text, text, text, text, text
) to authenticated;

-- ------------------------------------------------------------
-- 2. save_map
-- Menyimpan denah & daftar booth secara atomik dengan
-- optimistic locking (map_version), proteksi harga terkunci,
-- serta proteksi booth yang sudah memiliki pengajuan.
-- ------------------------------------------------------------
create or replace function public.save_map(
  p_event_id uuid,
  p_expected_version int,
  p_booths jsonb,
  p_map_image_path text default null,
  p_map_width_px int default null,
  p_map_height_px int default null,
  p_area_width_m numeric default null,
  p_area_length_m numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid         uuid;
  v_event       public.events;
  v_existing    public.booths;
  v_deleted     record;
  v_item        jsonb;
  v_id_text     text;
  v_id          uuid;
  v_code        text;
  v_x_num       numeric;
  v_y_num       numeric;
  v_w_num       numeric;
  v_h_num       numeric;
  v_x_pct       numeric(6,3);
  v_y_pct       numeric(6,3);
  v_w_pct       numeric(6,3);
  v_h_pct       numeric(6,3);
  v_price       int;
  v_facilities  text[];
  v_seen_codes  text[] := '{}'::text[];
  v_seen_ids    uuid[] := '{}'::uuid[];
  v_new_version int;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  if not private.punya_izin(p_event_id, 'edit_denah') then
    raise exception 'Anda tidak memiliki izin untuk mengedit denah acara ini'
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

  -- Lock seluruh booth acara untuk mencegah race condition
  perform 1
    from public.booths
   where event_id = p_event_id
     for update;

  if v_event.status <> 'draft' then
    raise exception 'Kembalikan acara ke Draf terlebih dahulu untuk mengedit denah'
      using errcode = 'P0001';
  end if;

  if v_event.first_approved_at is not null then
    raise exception 'Denah sudah terkunci sejak persetujuan pertama'
      using errcode = 'P0001';
  end if;

  if p_expected_version is null or v_event.map_version <> p_expected_version then
    raise exception 'Denah telah diperbarui oleh pengguna lain, silakan muat ulang'
      using errcode = '23505';
  end if;

  if p_map_width_px is not null and p_map_width_px <= 0 then
    raise exception 'Lebar gambar denah harus lebih dari 0 piksel'
      using errcode = '22023';
  end if;

  if p_map_height_px is not null and p_map_height_px <= 0 then
    raise exception 'Tinggi gambar denah harus lebih dari 0 piksel'
      using errcode = '22023';
  end if;

  if p_area_width_m is not null and p_area_width_m <= 0 then
    raise exception 'Lebar lahan harus lebih dari 0 meter'
      using errcode = '22023';
  end if;

  if p_area_length_m is not null and p_area_length_m <= 0 then
    raise exception 'Panjang lahan harus lebih dari 0 meter'
      using errcode = '22023';
  end if;

  if p_booths is null or jsonb_typeof(p_booths) <> 'array' then
    raise exception 'Daftar booth harus berupa array JSON'
      using errcode = '22023';
  end if;

  -- Pass 1: validasi seluruh item dan aturan proteksi
  for v_item in
    select value from jsonb_array_elements(p_booths)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Setiap item booth harus berupa objek JSON'
        using errcode = '22023';
    end if;

    v_code := trim(coalesce(v_item ->> 'code', ''));
    if v_code = '' then
      raise exception 'Kode booth wajib diisi'
        using errcode = '22023';
    end if;

    if lower(v_code) = any(v_seen_codes) then
      raise exception 'Kode booth "%" duplikat dalam denah', v_code
        using errcode = '23505';
    end if;
    v_seen_codes := array_append(v_seen_codes, lower(v_code));

    begin
      v_id_text := nullif(trim(v_item ->> 'id'), '');
      v_id := case when v_id_text is not null then v_id_text::uuid else null end;
      v_x_num := (v_item ->> 'x_pct')::numeric;
      v_y_num := (v_item ->> 'y_pct')::numeric;
      v_w_num := (v_item ->> 'w_pct')::numeric;
      v_h_num := (v_item ->> 'h_pct')::numeric;
      v_price := (v_item ->> 'price')::int;
    exception
      when invalid_text_representation or numeric_value_out_of_range then
        raise exception 'Format id, koordinat, ukuran, atau harga booth "%" tidak valid', v_code
          using errcode = '22023';
    end;

    if v_x_num is null or v_y_num is null or v_w_num is null or v_h_num is null
       or v_x_num < 0 or v_y_num < 0
       or v_w_num <= 0 or v_h_num <= 0
       or v_x_num > 100 or v_y_num > 100
       or v_w_num > 100 or v_h_num > 100
       or v_x_num + v_w_num > 100
       or v_y_num + v_h_num > 100 then
      raise exception 'Posisi dan ukuran booth "%" harus berada dalam batas 0 sampai 100 persen', v_code
        using errcode = '22023';
    end if;

    v_x_pct := v_x_num::numeric(6,3);
    v_y_pct := v_y_num::numeric(6,3);
    v_w_pct := v_w_num::numeric(6,3);
    v_h_pct := v_h_num::numeric(6,3);

    if v_w_pct <= 0 or v_h_pct <= 0
       or v_x_pct + v_w_pct > 100
       or v_y_pct + v_h_pct > 100 then
      raise exception 'Posisi dan ukuran booth "%" harus berada dalam batas 0 sampai 100 persen', v_code
        using errcode = '22023';
    end if;

    if v_price is null or v_price < 0 then
      raise exception 'Harga booth "%" wajib diisi dan tidak boleh negatif', v_code
        using errcode = '22023';
    end if;

    if (v_item -> 'facilities') is null or jsonb_typeof(v_item -> 'facilities') = 'null' then
      v_facilities := '{}'::text[];
    elsif jsonb_typeof(v_item -> 'facilities') <> 'array' then
      raise exception 'Fasilitas booth "%" harus berupa array', v_code
        using errcode = '22023';
    else
      if exists (
        select 1
          from jsonb_array_elements(v_item -> 'facilities') f
         where jsonb_typeof(f) <> 'string'
      ) then
        raise exception 'Setiap item fasilitas booth "%" harus berupa teks', v_code
          using errcode = '22023';
      end if;

      select coalesce(array_agg(elem), '{}'::text[])
        into v_facilities
        from jsonb_array_elements_text(v_item -> 'facilities') as t(elem);
    end if;

    if v_id is not null then
      if v_id = any(v_seen_ids) then
        raise exception 'ID booth "%" duplikat dalam daftar', v_id
          using errcode = '23505';
      end if;
      v_seen_ids := array_append(v_seen_ids, v_id);

      select *
        into v_existing
        from public.booths
       where id = v_id
         and event_id = p_event_id;

      if not found then
        raise exception 'Booth dengan ID "%" tidak ditemukan pada acara ini', v_id
          using errcode = 'P0002';
      end if;

      if v_event.first_published_at is not null and v_price <> v_existing.price then
        raise exception 'Harga booth "%" sudah terkunci sejak acara pertama kali diterbitkan', v_existing.code
          using errcode = 'P0001';
      end if;

      if exists (
        select 1
          from public.applications a
         where a.booth_id = v_existing.id
           and a.status = 'submitted'
      ) then
        if v_code is distinct from v_existing.code
           or v_x_pct is distinct from v_existing.x_pct
           or v_y_pct is distinct from v_existing.y_pct
           or v_w_pct is distinct from v_existing.w_pct
           or v_h_pct is distinct from v_existing.h_pct
           or v_price is distinct from v_existing.price
           or v_facilities is distinct from v_existing.facilities then
          raise exception 'Booth "%" sedang memiliki pengajuan menunggu review sehingga tidak dapat diubah', v_existing.code
            using errcode = 'P0001';
        end if;
      end if;
    end if;
  end loop;

  -- Cek proteksi hapus untuk booth yang tidak ada di p_booths
  for v_deleted in
    select b.id, b.code
      from public.booths b
     where b.event_id = p_event_id
       and not (b.id = any(v_seen_ids))
  loop
    if exists (
      select 1
        from public.applications a
       where a.booth_id = v_deleted.id
    ) then
      raise exception 'Booth "%" tidak dapat dihapus karena sudah memiliki riwayat pengajuan', v_deleted.code
        using errcode = 'P0001';
    end if;
  end loop;

  -- Pass 2: terapkan perubahan secara aman (hapus -> rename sementara -> upsert)
  delete from public.booths
   where event_id = p_event_id
     and not (id = any(v_seen_ids));

  -- Rename sementara kode booth yang berubah agar pertukaran kode tidak bentrok unique constraint
  for v_item in
    select value from jsonb_array_elements(p_booths)
  loop
    v_id_text := nullif(trim(v_item ->> 'id'), '');
    if v_id_text is not null then
      v_id := v_id_text::uuid;
      v_code := trim(v_item ->> 'code');

      update public.booths
         set code = '__tmp_' || id::text
       where id = v_id
         and event_id = p_event_id
         and code is distinct from v_code;
    end if;
  end loop;

  -- Update booth lama & insert booth baru
  for v_item in
    select value from jsonb_array_elements(p_booths)
  loop
    v_id_text := nullif(trim(v_item ->> 'id'), '');
    v_id := case when v_id_text is not null then v_id_text::uuid else null end;
    v_code := trim(v_item ->> 'code');
    v_x_pct := ((v_item ->> 'x_pct')::numeric)::numeric(6,3);
    v_y_pct := ((v_item ->> 'y_pct')::numeric)::numeric(6,3);
    v_w_pct := ((v_item ->> 'w_pct')::numeric)::numeric(6,3);
    v_h_pct := ((v_item ->> 'h_pct')::numeric)::numeric(6,3);
    v_price := (v_item ->> 'price')::int;

    if (v_item -> 'facilities') is null or jsonb_typeof(v_item -> 'facilities') = 'null' then
      v_facilities := '{}'::text[];
    else
      select coalesce(array_agg(elem), '{}'::text[])
        into v_facilities
        from jsonb_array_elements_text(v_item -> 'facilities') as t(elem);
    end if;

    if v_id is not null then
      update public.booths
         set code       = v_code,
             x_pct      = v_x_pct,
             y_pct      = v_y_pct,
             w_pct      = v_w_pct,
             h_pct      = v_h_pct,
             price      = v_price,
             facilities = v_facilities
       where id = v_id
         and event_id = p_event_id
         and (
           code is distinct from v_code
           or x_pct is distinct from v_x_pct
           or y_pct is distinct from v_y_pct
           or w_pct is distinct from v_w_pct
           or h_pct is distinct from v_h_pct
           or price is distinct from v_price
           or facilities is distinct from v_facilities
         );
    else
      insert into public.booths (
        event_id, code, x_pct, y_pct, w_pct, h_pct, price, facilities
      )
      values (
        p_event_id, v_code, v_x_pct, v_y_pct, v_w_pct, v_h_pct, v_price, v_facilities
      );
    end if;
  end loop;

  perform set_config('campusbooth.rpc_bypass', 'on', true);

  update public.events
     set map_image_path = coalesce(nullif(trim(p_map_image_path), ''), map_image_path),
         map_width_px   = coalesce(p_map_width_px, map_width_px),
         map_height_px  = coalesce(p_map_height_px, map_height_px),
         area_width_m   = coalesce(p_area_width_m, area_width_m),
         area_length_m  = coalesce(p_area_length_m, area_length_m),
         map_version    = map_version + 1
   where id = p_event_id
  returning map_version into v_new_version;

  return jsonb_build_object(
    'map_version', v_new_version,
    'booths', coalesce(
      (
        select jsonb_agg(to_jsonb(b) order by b.code)
          from public.booths b
         where b.event_id = p_event_id
      ),
      '[]'::jsonb
    )
  );
end;
$$;

revoke all on function public.save_map(
  uuid, int, jsonb, text, int, int, numeric, numeric
) from public, anon;
grant execute on function public.save_map(
  uuid, int, jsonb, text, int, int, numeric, numeric
) to authenticated;

-- ------------------------------------------------------------
-- 3. publish_event
-- Menerbitkan acara setelah validasi minimal 1 booth, batas
-- koordinat valid, dan tidak ada booth yang saling bertumpuk.
-- ------------------------------------------------------------
create or replace function public.publish_event(p_event_id uuid)
returns public.events
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid         uuid;
  v_event       public.events;
  v_booth_count int;
  v_invalid_code text;
  v_overlap_a   text;
  v_overlap_b   text;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  if not private.is_ketua(p_event_id) then
    raise exception 'Hanya Ketua acara yang boleh menerbitkan acara'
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

  perform 1
    from public.booths
   where event_id = p_event_id
     for update;

  if v_event.status <> 'draft' then
    raise exception 'Hanya acara berstatus Draf yang dapat diterbitkan'
      using errcode = 'P0001';
  end if;

  select count(*)
    into v_booth_count
    from public.booths
   where event_id = p_event_id;

  if v_booth_count < 1 then
    raise exception 'Acara harus memiliki minimal 1 booth sebelum diterbitkan'
      using errcode = 'P0001';
  end if;

  select b.code
    into v_invalid_code
    from public.booths b
   where b.event_id = p_event_id
     and (
       b.x_pct < 0
       or b.y_pct < 0
       or b.w_pct <= 0
       or b.h_pct <= 0
       or b.x_pct + b.w_pct > 100
       or b.y_pct + b.h_pct > 100
     )
   limit 1;

  if v_invalid_code is not null then
    raise exception 'Posisi atau ukuran booth "%" tidak valid', v_invalid_code
      using errcode = 'P0001';
  end if;

  select a.code, b.code
    into v_overlap_a, v_overlap_b
    from public.booths a
    join public.booths b
      on a.event_id = b.event_id
     and a.id < b.id
   where a.event_id = p_event_id
     and a.x_pct < b.x_pct + b.w_pct
     and a.x_pct + a.w_pct > b.x_pct
     and a.y_pct < b.y_pct + b.h_pct
     and a.y_pct + a.h_pct > b.y_pct
   limit 1;

  if v_overlap_a is not null then
    raise exception 'Booth "%" dan "%" saling bertumpuk pada denah', v_overlap_a, v_overlap_b
      using errcode = 'P0001';
  end if;

  perform set_config('campusbooth.rpc_bypass', 'on', true);

  update public.events
     set status             = 'published',
         first_published_at = coalesce(first_published_at, now())
   where id = p_event_id
  returning * into v_event;

  return v_event;
end;
$$;

revoke all on function public.publish_event(uuid) from public, anon;
grant execute on function public.publish_event(uuid) to authenticated;

-- ------------------------------------------------------------
-- 4. submit_application
-- Tenant mengajukan booth pada acara terbit (periode buka atau
-- slot booth yang dibuka ulang).
-- ------------------------------------------------------------
create or replace function public.submit_application(
  p_event_id uuid,
  p_booth_id uuid,
  p_business_name text,
  p_category text,
  p_description text,
  p_proposal_path text
)
returns public.applications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid           uuid;
  v_event         public.events;
  v_booth         public.booths;
  v_in_reg_window boolean;
  v_is_reopened   boolean;
  v_app           public.applications;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  if private.is_panitia(p_event_id) then
    raise exception 'Panitia tidak boleh mengajukan booth di acaranya sendiri'
      using errcode = '42501';
  end if;

  if nullif(trim(p_business_name), '') is null then
    raise exception 'Nama usaha wajib diisi'
      using errcode = '22023';
  end if;

  if nullif(trim(p_category), '') is null then
    raise exception 'Kategori usaha wajib diisi'
      using errcode = '22023';
  end if;

  if nullif(trim(p_description), '') is null then
    raise exception 'Deskripsi usaha wajib diisi'
      using errcode = '22023';
  end if;

  if nullif(trim(p_proposal_path), '') is null then
    raise exception 'File proposal wajib diunggah'
      using errcode = '22023';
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

  select *
    into v_booth
    from public.booths
   where id = p_booth_id
     and event_id = p_event_id
     for update;

  if not found then
    raise exception 'Booth tidak ditemukan pada acara ini'
      using errcode = 'P0002';
  end if;

  if exists (
    select 1
      from public.event_restrictions er
     where er.event_id = p_event_id
       and er.tenant_id = v_uid
  ) then
    raise exception 'Akun Anda dibatasi untuk mengajukan booth pada acara ini'
      using errcode = '42501';
  end if;

  if v_event.status <> 'published' then
    raise exception 'Acara tidak sedang membuka pengajuan booth'
      using errcode = 'P0001';
  end if;

  v_in_reg_window := now() between v_event.registration_opens_at and v_event.registration_closes_at;
  v_is_reopened := v_booth.reopened_until is not null and now() <= v_booth.reopened_until;

  if not v_in_reg_window and not v_is_reopened then
    raise exception 'Periode pendaftaran acara sedang ditutup'
      using errcode = 'P0001';
  end if;

  if exists (
    select 1
      from public.applications a
     where a.booth_id = p_booth_id
       and a.status in ('awaiting_payment', 'payment_review', 'confirmed')
  ) then
    raise exception 'Booth ini sudah dipesan atau terisi'
      using errcode = '23505';
  end if;

  if exists (
    select 1
      from public.applications a
     where a.booth_id = p_booth_id
       and a.closes_booth = true
  ) then
    raise exception 'Booth ini sudah ditutup dan tidak dapat diajukan'
      using errcode = 'P0001';
  end if;

  if exists (
    select 1
      from public.applications a
     where a.event_id = p_event_id
       and a.tenant_id = v_uid
       and a.status in ('submitted', 'awaiting_payment', 'payment_review', 'confirmed')
  ) then
    raise exception 'Anda sudah memiliki pengajuan aktif pada acara ini'
      using errcode = '23505';
  end if;

  insert into public.applications (
    event_id,
    booth_id,
    tenant_id,
    business_name,
    category,
    description,
    proposal_path,
    price_snapshot,
    status,
    is_reopened_slot
  )
  values (
    p_event_id,
    p_booth_id,
    v_uid,
    trim(p_business_name),
    trim(p_category),
    trim(p_description),
    trim(p_proposal_path),
    v_booth.price,
    'submitted',
    v_is_reopened
  )
  returning * into v_app;

  return v_app;
end;
$$;

revoke all on function public.submit_application(
  uuid, uuid, text, text, text, text
) from public, anon;
grant execute on function public.submit_application(
  uuid, uuid, text, text, text, text
) to authenticated;

-- ------------------------------------------------------------
-- 5. approve_application
-- Ketua menyetujui pengajuan -> awaiting_payment, hitung tenggat,
-- tolak otomatis pengajuan lain di booth sama, kunci denah.
-- ------------------------------------------------------------
create or replace function public.approve_application(p_application_id uuid)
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
  v_booth    public.booths;
  v_app      public.applications;
  v_deadline timestamptz;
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
    raise exception 'Hanya Ketua acara yang boleh menyetujui pengajuan'
      using errcode = '42501';
  end if;

  -- Lock urutan kanonik: events -> booths -> applications
  select *
    into v_event
    from public.events
   where id = v_event_id
     for update;

  select *
    into v_booth
    from public.booths
   where id = v_booth_id
     for update;

  select *
    into v_app
    from public.applications
   where id = p_application_id
     for update;

  if v_event.status <> 'published' then
    raise exception 'Pengajuan hanya dapat disetujui saat acara berstatus Terbit'
      using errcode = 'P0001';
  end if;

  if v_app.status <> 'submitted' then
    raise exception 'Hanya pengajuan berstatus Menunggu Review yang dapat disetujui'
      using errcode = 'P0001';
  end if;

  if exists (
    select 1
      from public.applications a
     where a.booth_id = v_booth_id
       and a.status in ('awaiting_payment', 'payment_review', 'confirmed')
  ) then
    raise exception 'Booth ini sudah memiliki reservasi aktif'
      using errcode = '23505';
  end if;

  if exists (
    select 1
      from public.applications a
     where a.booth_id = v_booth_id
       and a.closes_booth = true
  ) then
    raise exception 'Booth ini sudah ditutup'
      using errcode = 'P0001';
  end if;

  v_deadline := now() + interval '48 hours';
  if v_app.is_reopened_slot then
    v_deadline := least(
      v_deadline,
      ((v_event.start_date - 1)::timestamp + time '23:59:59') at time zone 'Asia/Jakarta'
    );
    if v_deadline <= now() then
      raise exception 'Tenggat pembayaran untuk slot booth yang dibuka ulang sudah terlewati'
        using errcode = 'P0001';
    end if;
  end if;

  update public.applications
     set status           = 'awaiting_payment',
         amount           = price_snapshot,
         payment_deadline = v_deadline,
         decided_by       = v_uid,
         decided_at       = now()
   where id = p_application_id
  returning * into v_app;

  update public.applications
     set status          = 'rejected',
         rejected_reason = 'Booth telah disetujui untuk pengaju lain',
         decided_by      = v_uid,
         decided_at      = now()
   where booth_id = v_booth_id
     and id <> p_application_id
     and status = 'submitted';

  perform set_config('campusbooth.rpc_bypass', 'on', true);

  update public.events
     set first_approved_at = coalesce(first_approved_at, now())
   where id = v_event_id;

  return v_app;
end;
$$;

revoke all on function public.approve_application(uuid) from public, anon;
grant execute on function public.approve_application(uuid) to authenticated;

-- ------------------------------------------------------------
-- 6. reject_application
-- Ketua menolak pengajuan yang masih berstatus submitted.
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
         rejected_reason = nullif(trim(p_reason), ''),
         decided_by      = v_uid,
         decided_at      = now()
   where id = p_application_id
  returning * into v_app;

  return v_app;
end;
$$;

revoke all on function public.reject_application(uuid, text) from public, anon;
grant execute on function public.reject_application(uuid, text) to authenticated;

-- ------------------------------------------------------------
-- 7. submit_payment_proof
-- Tenant mengunggah bukti bayar -> baris baru di payment_proofs
-- dan status pengajuan berubah menjadi payment_review.
-- ------------------------------------------------------------
create or replace function public.submit_payment_proof(
  p_application_id uuid,
  p_file_path text,
  p_accept_terms boolean default true
)
returns public.payment_proofs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid;
  v_event_id uuid;
  v_event    public.events;
  v_app      public.applications;
  v_proof    public.payment_proofs;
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
    raise exception 'Anda tidak berhak mengunggah bukti pembayaran untuk pengajuan ini'
      using errcode = '42501';
  end if;

  if v_event.status <> 'published' then
    raise exception 'Bukti pembayaran hanya dapat diunggah saat acara berstatus Terbit'
      using errcode = 'P0001';
  end if;

  if v_app.status <> 'awaiting_payment' then
    raise exception 'Bukti pembayaran hanya dapat diunggah saat status Menunggu Pembayaran'
      using errcode = 'P0001';
  end if;

  if not coalesce(p_accept_terms, false) and v_app.terms_accepted_at is null then
    raise exception 'Anda harus menyetujui syarat dan ketentuan terlebih dahulu'
      using errcode = '22023';
  end if;

  if nullif(trim(p_file_path), '') is null then
    raise exception 'File bukti pembayaran wajib diunggah'
      using errcode = '22023';
  end if;

  if v_app.payment_deadline is null or now() > v_app.payment_deadline then
    raise exception 'Tenggat pembayaran sudah lewat'
      using errcode = 'P0001';
  end if;

  insert into public.payment_proofs (
    application_id,
    file_path,
    status
  )
  values (
    p_application_id,
    trim(p_file_path),
    'pending'
  )
  returning * into v_proof;

  update public.applications
     set status            = 'payment_review',
         terms_accepted_at = coalesce(terms_accepted_at, now())
   where id = p_application_id;

  return v_proof;
end;
$$;

revoke all on function public.submit_payment_proof(uuid, text, boolean) from public, anon;
grant execute on function public.submit_payment_proof(uuid, text, boolean) to authenticated;

-- ------------------------------------------------------------
-- 8. verify_payment
-- Ketua / panitia berizin verifikasi menyetujui bukti bayar,
-- menerbitkan reservation_number, dan mengonfirmasi reservasi
-- (atau langsung awaiting_refund jika acara baru dibatalkan).
-- ------------------------------------------------------------
create or replace function public.verify_payment(p_application_id uuid)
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
  v_booth    public.booths;
  v_app      public.applications;
  v_proof    public.payment_proofs;
  v_res_no   text;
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

  if not private.punya_izin(v_event_id, 'verifikasi') then
    raise exception 'Anda tidak memiliki izin verifikasi pembayaran pada acara ini'
      using errcode = '42501';
  end if;

  select *
    into v_event
    from public.events
   where id = v_event_id
     for update;

  select *
    into v_booth
    from public.booths
   where id = v_booth_id
     for update;

  select *
    into v_app
    from public.applications
   where id = p_application_id
     for update;

  if v_app.status <> 'payment_review' then
    raise exception 'Hanya pengajuan berstatus Pembayaran Sedang Diverifikasi yang dapat diverifikasi'
      using errcode = 'P0001';
  end if;

  if v_event.status not in ('published', 'cancelled') then
    raise exception 'Pembayaran tidak dapat diverifikasi pada status acara saat ini'
      using errcode = 'P0001';
  end if;

  select *
    into v_proof
    from public.payment_proofs
   where application_id = p_application_id
     and status = 'pending'
   order by uploaded_at desc
   limit 1
     for update;

  if not found then
    raise exception 'Tidak ditemukan bukti pembayaran yang menunggu verifikasi'
      using errcode = 'P0002';
  end if;

  update public.payment_proofs
     set status      = 'accepted',
         reviewed_by = v_uid,
         reviewed_at = now()
   where id = v_proof.id;

  if v_app.reservation_number is not null then
    v_res_no := v_app.reservation_number;
  else
    v_res_no := 'CB-'
      || to_char(now() at time zone 'Asia/Jakarta', 'YYYY')
      || '-'
      || lpad(nextval('public.reservation_number_seq')::text, 6, '0');
  end if;

  update public.applications
     set status             = case
                                when v_event.status = 'cancelled' then 'awaiting_refund'::public.application_status
                                else 'confirmed'::public.application_status
                              end,
         verified_by        = v_uid,
         verified_at        = now(),
         reservation_number = v_res_no
   where id = p_application_id
  returning * into v_app;

  update public.booths
     set reopened_until = null
   where id = v_booth_id;

  return v_app;
end;
$$;

revoke all on function public.verify_payment(uuid) from public, anon;
grant execute on function public.verify_payment(uuid) to authenticated;

-- ------------------------------------------------------------
-- 9. reject_payment_proof
-- Ketua / panitia berizin verifikasi menolak bukti bayar,
-- memberi tenggat unggah ulang baru (atau membatalkan jika
-- acara sudah dibatalkan).
-- ------------------------------------------------------------
create or replace function public.reject_payment_proof(
  p_proof_id uuid,
  p_reason text,
  p_resubmit_deadline timestamptz default null
)
returns public.applications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid;
  v_app_id    uuid;
  v_event_id  uuid;
  v_event     public.events;
  v_app       public.applications;
  v_proof     public.payment_proofs;
  v_h1_cutoff timestamptz;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Anda harus login terlebih dahulu'
      using errcode = '42501';
  end if;

  select pp.application_id
    into v_app_id
    from public.payment_proofs pp
   where pp.id = p_proof_id;

  if not found then
    raise exception 'Bukti pembayaran tidak ditemukan'
      using errcode = 'P0002';
  end if;

  select a.event_id
    into v_event_id
    from public.applications a
   where a.id = v_app_id;

  if not found then
    raise exception 'Pengajuan tidak ditemukan'
      using errcode = 'P0002';
  end if;

  if not private.punya_izin(v_event_id, 'verifikasi') then
    raise exception 'Anda tidak memiliki izin verifikasi pembayaran pada acara ini'
      using errcode = '42501';
  end if;

  -- Lock urutan kanonik: events -> applications -> payment_proofs
  select *
    into v_event
    from public.events
   where id = v_event_id
     for update;

  select *
    into v_app
    from public.applications
   where id = v_app_id
     for update;

  select *
    into v_proof
    from public.payment_proofs
   where id = p_proof_id
     for update;

  if v_proof.status <> 'pending' then
    raise exception 'Bukti pembayaran ini sudah diproses sebelumnya'
      using errcode = 'P0001';
  end if;

  if v_app.status <> 'payment_review' then
    raise exception 'Status pengajuan bukan Pembayaran Sedang Diverifikasi'
      using errcode = 'P0001';
  end if;

  if v_event.status not in ('published', 'cancelled') then
    raise exception 'Bukti pembayaran tidak dapat diproses pada status acara saat ini'
      using errcode = 'P0001';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'Alasan penolakan bukti pembayaran wajib diisi'
      using errcode = '22023';
  end if;

  if v_event.status = 'cancelled' then
    update public.payment_proofs
       set status            = 'rejected',
           rejected_reason   = trim(p_reason),
           resubmit_deadline = null,
           reviewed_by       = v_uid,
           reviewed_at       = now()
     where id = p_proof_id;

    update public.applications
       set status        = 'cancelled',
           cancel_reason = 'Bukti pembayaran ditolak saat acara dibatalkan'
     where id = v_app_id
    returning * into v_app;

    return v_app;
  end if;

  -- Acara berstatus published
  if p_resubmit_deadline is null or p_resubmit_deadline <= now() then
    raise exception 'Tenggat unggah ulang harus berada di masa depan'
      using errcode = '22023';
  end if;

  if v_app.is_reopened_slot then
    v_h1_cutoff := ((v_event.start_date - 1)::timestamp + time '23:59:59') at time zone 'Asia/Jakarta';
    if p_resubmit_deadline > v_h1_cutoff then
      raise exception 'Tenggat unggah ulang untuk slot booth yang dibuka ulang tidak boleh melewati H-1 pukul 23:59 WIB'
        using errcode = '22023';
    end if;
  end if;

  update public.payment_proofs
     set status            = 'rejected',
         rejected_reason   = trim(p_reason),
         resubmit_deadline = p_resubmit_deadline,
         reviewed_by       = v_uid,
         reviewed_at       = now()
   where id = p_proof_id;

  update public.applications
     set status           = 'awaiting_payment',
         payment_deadline = p_resubmit_deadline
   where id = v_app_id
  returning * into v_app;

  return v_app;
end;
$$;

revoke all on function public.reject_payment_proof(uuid, text, timestamptz) from public, anon;
grant execute on function public.reject_payment_proof(uuid, text, timestamptz) to authenticated;
