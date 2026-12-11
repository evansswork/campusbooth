-- ============================================================
-- Migrasi Evan: pembatalan otomatis pengajuan yang lewat tenggat bayar
-- Jalan tiap 5 menit lewat pg_cron.
--   Menunggu Pembayaran + payment_deadline lewat + acara Terbit
--   -> Dibatalkan, booth kembali Tersedia.
--   Slot yang dibuka ulang (is_reopened_slot) -> booth Ditutup,
--   sama seperti cancel_reservation milik Allan.
-- ============================================================

-- 1. Aktifkan pg_cron (cara resmi Supabase)
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- 2. Fungsi pembatal (hanya dipanggil cron, tidak bisa dari aplikasi)
create or replace function private.expire_overdue_payments()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app   record;
  v_count int := 0;
begin
  for v_app in
    select a.id, a.booth_id, a.is_reopened_slot
      from public.applications a
      join public.events e on e.id = a.event_id
     where a.status = 'awaiting_payment'
       and a.payment_deadline < now()
       and e.status = 'published'
     order by a.payment_deadline
       for update of a skip locked
  loop
    update public.applications
       set status        = 'cancelled',
           cancel_reason = 'Tenggat pembayaran terlewati (dibatalkan otomatis)',
           closes_booth  = case when is_reopened_slot then true else closes_booth end
     where id = v_app.id
       and status = 'awaiting_payment';

    if v_app.is_reopened_slot then
      update public.booths
         set reopened_until = null
       where id = v_app.booth_id;
    end if;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function private.expire_overdue_payments() from public, anon, authenticated;

-- 3. Jadwal (nama sama = jadwal lama diganti, aman dijalankan ulang)
select cron.schedule(
  'batalkan-tenggat-bayar',
  '*/5 * * * *',
  $$select private.expire_overdue_payments()$$
);

-- Riwayat cron tidak terhapus sendiri: bersihkan yang lebih dari 7 hari, tiap jam 03.00 UTC
select cron.schedule(
  'bersihkan-log-cron',
  '0 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);