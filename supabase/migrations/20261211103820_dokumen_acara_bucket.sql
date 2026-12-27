-- Migrasi 4 : bucket privat untuk tanda tangan & cap Ketua (dipakai surat PDF)
-- Path: {event_id}/ttd.png dan {event_id}/cap.png
-- Policy unggah (khusus Ketua acara) menyusul setelah tabel events & fungsi is_ketua milik Allan ada.
-- File hanya dibaca server (route PDF) dengan secret key, jadi TIDAK perlu policy baca untuk user.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dokumen-acara', 'dokumen-acara', false, 1048576, array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

-- Hilangkan peringatan Security Advisor: fungsi pemicu bawaan Supabase ini
-- tidak perlu bisa dipanggil lewat API. Pemicunya tetap berjalan.
-- Di database baru fungsinya bisa belum ada, jadi dicek dulu.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;