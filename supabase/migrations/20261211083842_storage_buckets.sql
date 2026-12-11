-- Migrasi 2 : bucket Storage + batas ukuran dan tipe file
-- Policy tulis/baca file privat menyusul setelah tabel events & applications ada.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('denah',        'denah',        true,  10485760, array['image/png','image/jpeg']),
  ('booth-assets', 'booth-assets', true,  1048576,  array['image/png','image/jpeg']),
  ('proposal',     'proposal',     false, 5242880,  array['application/pdf']),
  ('bukti-bayar',  'bukti-bayar',  false, 5242880,  array['image/png','image/jpeg','application/pdf']),
  ('bukti-refund', 'bukti-refund', false, 5242880,  array['image/png','image/jpeg','application/pdf'])
on conflict (id) do nothing;