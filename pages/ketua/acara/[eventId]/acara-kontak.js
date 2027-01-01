import { useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import PopupGalat from '../../../../components/ketua/PopupGalat';
import { tampilkanGalat } from '../../../../components/ketua/pesanGalat';
import BingkaiDialog from '../../../../components/ketua/BingkaiDialog';
import {
  formatRupiah,
  formatTanggalLengkap,
} from '../../../../components/ketua/format';
import {
  cekJadwalAcara,
  dariInputWib,
  keInputWib,
} from '../../../../components/ketua/waktuWib';
import { dataWajib } from '@/lib/supabase/hasil';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';
import { BUCKET, PATH, cekFile } from '@/lib/storage';

function toInputDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return String(isoString).slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export async function getServerSideProps(context) {
  const auth = await requireUser(context);
  if (auth.redirect) return auth;

  const { supabase, claims } = auth;
  const { eventId } = context.params;
  const userId = claims.sub;

  const [
    { data: profil, error: errProfil },
    { data: acaraSaya, error: errAcaraSaya },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, phone_wa')
      .eq('id', userId)
      .single(),
    supabase
      .from('event_members')
      .select('role, can_edit_map, can_verify_payment, events(id, slug, name, status)')
      .eq('user_id', userId),
  ]);

  if (errProfil) {
    console.error('[acara-kontak] Gagal memuat profil:', errProfil);
  }
  dataWajib({ error: errAcaraSaya }, 'keanggotaan acara');

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    eventId
  );

  const acara = dataWajib(
    await supabase
      .from('events')
      .select('*')
      .eq(isUuid ? 'id' : 'slug', eventId)
      .maybeSingle(),
    'acara'
  );
  if (!acara) return { notFound: true };

  const member =
    (acaraSaya || []).find((m) => m.events?.id === acara.id) || null;

  if (!member) {
    return {
      redirect: {
        destination: '/ketua',
        permanent: false,
      },
    };
  }

  if (member.role !== 'ketua') {
    return {
      redirect: {
        destination: `/ketua/acara/${acara.slug || acara.id}`,
        permanent: false,
      },
    };
  }

  // Ambil daftar pengajuan untuk hitung dampak status & pembatalan acara
  const { data: daftarPengajuan, error: errPengajuan } = await supabase
    .from('applications')
    .select('id, status, price_snapshot, amount')
    .eq('event_id', acara.id);

  dataWajib({ error: errPengajuan }, 'pengajuan');

  const apps = daftarPengajuan || [];

  const statusDisetujui = ['awaiting_payment', 'payment_review', 'confirmed'];
  const statusTerkonfirmasi = ['confirmed'];
  const statusMenungguReviewBayar = ['submitted', 'awaiting_payment'];

  const jumlahDisetujui = apps.filter((p) =>
    statusDisetujui.includes(String(p.status || '').toLowerCase())
  ).length;

  const terkonfirmasiList = apps.filter((p) =>
    statusTerkonfirmasi.includes(String(p.status || '').toLowerCase())
  );

  const ringkasanBatal = {
    terkonfirmasiCount: terkonfirmasiList.length,
    totalRefund: terkonfirmasiList.reduce(
      (acc, cur) => acc + Number(cur.amount ?? cur.price_snapshot ?? 0),
      0
    ),
    menungguReviewBayarCount: apps.filter((p) =>
      statusMenungguReviewBayar.includes(String(p.status || '').toLowerCase())
    ).length,
    menungguReviewCount: apps.filter(
      (p) => String(p.status || '').toLowerCase() === 'submitted'
    ).length,
    menungguBayarCount: apps.filter(
      (p) => String(p.status || '').toLowerCase() === 'awaiting_payment'
    ).length,
    sedangDiverifikasiCount: apps.filter(
      (p) => String(p.status || '').toLowerCase() === 'payment_review'
    ).length,
  };

  return {
    props: {
      acara,
      acaraSaya: acaraSaya || [],
      member,
      profil: profil
        ? { ...profil, email: claims.email || '' }
        : { full_name: 'Ketua', email: claims.email || '' },
      jumlahDisetujui,
      ringkasanBatal,
    },
  };
}

export default function AcaraKontakPage({
  acara: acaraAwal,
  acaraSaya,
  member,
  profil,
  jumlahDisetujui = 0,
  ringkasanBatal = {
    terkonfirmasiCount: 0,
    totalRefund: 0,
    menungguReviewBayarCount: 0,
    menungguReviewCount: 0,
    menungguBayarCount: 0,
    sedangDiverifikasiCount: 0,
  },
}) {
  const router = useRouter();
  const [acara, setAcara] = useState(acaraAwal);
  const bolehKelola = member?.role === 'ketua';

  const [form, setForm] = useState({
    name: acaraAwal.name || '',
    location: acaraAwal.location || '',
    start_date: toInputDate(acaraAwal.start_date),
    end_date: toInputDate(acaraAwal.end_date),
    registration_opens_at: keInputWib(acaraAwal.registration_opens_at),
    registration_closes_at: keInputWib(acaraAwal.registration_closes_at),
    payment_bank: acaraAwal.payment_bank || '',
    payment_account_no: acaraAwal.payment_account_no || '',
    payment_account_name: acaraAwal.payment_account_name || '',
    payment_deadline_label: '2 × 24 jam sejak disetujui',
    payment_instructions:
      acaraAwal.payment_instructions ||
      'Tidak ada pengembalian dana jika tenant mengundurkan diri. Pengembalian penuh jika panitia membatalkan acara.',
    contact_name: acaraAwal.contact_name || '',
    contact_whatsapp: acaraAwal.contact_whatsapp || '',
    contact_email: acaraAwal.contact_email || '',
    service_hours:
      acaraAwal.service_hours || 'Senin–Jumat, 09.00–17.00',
    signer_name: acaraAwal.signer_name || '',
    signer_title: acaraAwal.signer_title || '',
  });

  const [sedangSimpan, setSedangSimpan] = useState(false);
  const [sedangUbahStatus, setSedangUbahStatus] = useState(false);
  const [sedangUnggahDokumen, setSedangUnggahDokumen] = useState({
    ttd: false,
    cap: false,
  });
  const [modalKonfirmasiStatus, setModalKonfirmasiStatus] = useState(null);
  const [alasanBatal, setAlasanBatal] = useState('');
  const [konfirmasiKetikBatal, setKonfirmasiKetikBatal] = useState('');
  const [pesan, setPesan] = useState(null);

  const statusSaatIni = String(acara.status || 'draft').toLowerCase();
  const isDraft = statusSaatIni === 'draft';
  const isPublished = statusSaatIni === 'published';
  const isCompleted = statusSaatIni === 'finished';
  const isCancelled = statusSaatIni === 'cancelled';

  const denahTerkunci = jumlahDisetujui > 0 || Boolean(acara.first_approved_at);
  const tanggalTerkunci = Boolean(acara.first_approved_at);

  // Setelah acara Selesai, pengajuan dan pembayaran tidak bisa diputuskan lagi.
  const pengajuanBelumTuntas = [
    ringkasanBatal.menungguReviewCount > 0 &&
      `${ringkasanBatal.menungguReviewCount} pengajuan menunggu review`,
    ringkasanBatal.menungguBayarCount > 0 &&
      `${ringkasanBatal.menungguBayarCount} pengajuan menunggu pembayaran`,
    ringkasanBatal.sedangDiverifikasiCount > 0 &&
      `${ringkasanBatal.sedangDiverifikasiCount} bukti transfer menunggu verifikasi`,
  ].filter(Boolean);
  const belumBisaSelesai = pengajuanBelumTuntas.length > 0;
  const tanggalTerbit = formatTanggalLengkap(
    acara.first_published_at || acara.created_at,
    null
  );

  const bisaKonfirmasiBatal = useMemo(() => {
    return (
      alasanBatal.trim().length > 0 &&
      konfirmasiKetikBatal.trim().toUpperCase() === 'BATALKAN' &&
      !sedangUbahStatus
    );
  }, [alasanBatal, konfirmasiKetikBatal, sedangUbahStatus]);

  function ubahField(key, val) {
    setForm((prev) => ({ ...prev, [key]: val }));
  }

  function tutupModalStatus() {
    if (sedangUbahStatus) return;
    setModalKonfirmasiStatus(null);
    setAlasanBatal('');
    setKonfirmasiKetikBatal('');
  }

  async function handleSimpan(e) {
    e.preventDefault();
    if (!bolehKelola) return;

    // Hanya diperiksa bila jadwalnya diubah, supaya acara lama dengan jadwal lain
    // tetap bisa memperbarui kontak dan rekeningnya.
    const jadwalBerubah =
      form.start_date !== toInputDate(acara.start_date) ||
      form.end_date !== toInputDate(acara.end_date) ||
      form.registration_opens_at !== keInputWib(acara.registration_opens_at) ||
      form.registration_closes_at !== keInputWib(acara.registration_closes_at);
    const alasanJadwal =
      jadwalBerubah &&
      cekJadwalAcara({
        mulai: form.start_date,
        selesai: form.end_date,
        buka: dariInputWib(form.registration_opens_at),
        tutup: dariInputWib(form.registration_closes_at),
      });
    if (alasanJadwal) {
      tampilkanGalat(setPesan, 'Perubahan acara belum bisa disimpan', alasanJadwal);
      return;
    }

    setSedangSimpan(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const payload = {
        name: form.name.trim(),
        location: form.location.trim(),
        ...(tanggalTerkunci
          ? {}
          : {
              start_date: form.start_date || null,
              end_date: form.end_date || null,
            }),
        registration_opens_at: dariInputWib(form.registration_opens_at),
        registration_closes_at: dariInputWib(form.registration_closes_at),
        payment_bank: form.payment_bank.trim() || null,
        payment_account_no: form.payment_account_no.trim() || null,
        payment_account_name: form.payment_account_name.trim() || null,
        payment_instructions: form.payment_instructions.trim() || null,
        contact_name: form.contact_name.trim() || null,
        contact_whatsapp: form.contact_whatsapp.trim() || null,
        contact_email: form.contact_email.trim() || null,
        service_hours: form.service_hours.trim() || null,
        signer_name: form.signer_name.trim() || null,
        signer_title: form.signer_title.trim() || null,
      };

      const { data, error } = await supabase
        .from('events')
        .update(payload)
        .eq('id', acara.id)
        .select('*')
        .single();

      if (error) throw error;

      if (data) setAcara(data);
      setPesan({
        jenis: 'sukses',
        teks: 'Perubahan informasi acara & kontak berhasil disimpan.',
      });
    } catch (err) {
      tampilkanGalat(setPesan, 'Perubahan acara gagal disimpan', err);
    } finally {
      setSedangSimpan(false);
    }
  }

  async function handleUnggahDokumenSurat(jenis, file) {
    if (!bolehKelola || !file || isCancelled) return;

    const errCek = cekFile(BUCKET.DOKUMEN_ACARA, file);
    if (errCek) {
      tampilkanGalat(setPesan, 'File tidak bisa dipakai', errCek);
      return;
    }
    if (file.type !== 'image/png') {
      tampilkanGalat(
        setPesan,
        'File tidak bisa dipakai',
        'Format file harus PNG (latar transparan).'
      );
      return;
    }

    setSedangUnggahDokumen((prev) => ({ ...prev, [jenis]: true }));
    setPesan(null);

    try {
      const supabase = createClient();
      const filePath =
        jenis === 'ttd'
          ? PATH.ttd(acara.id, file)
          : PATH.cap(acara.id, file);

      const { error: uploadErr } = await supabase.storage
        .from(BUCKET.DOKUMEN_ACARA)
        .upload(filePath, file, { upsert: true });

      if (uploadErr) throw uploadErr;

      const kolom = jenis === 'ttd' ? 'signature_path' : 'stamp_path';
      const { data, error: updErr } = await supabase
        .from('events')
        .update({ [kolom]: filePath })
        .eq('id', acara.id)
        .select('*')
        .single();

      if (updErr) throw updErr;
      if (data) setAcara(data);

      setPesan({
        jenis: 'sukses',
        teks:
          jenis === 'ttd'
            ? 'Gambar tanda tangan berhasil diunggah.'
            : 'Gambar cap panitia berhasil diunggah.',
      });
    } catch (err) {
      tampilkanGalat(setPesan, 'Dokumen surat gagal diunggah', err);
    } finally {
      setSedangUnggahDokumen((prev) => ({ ...prev, [jenis]: false }));
    }
  }

  async function handleUbahStatus(statusBaru) {
    if (!bolehKelola) return;

    setSedangUbahStatus(true);
    setPesan(null);

    const judulGagal =
      {
        cancelled: 'Acara gagal dibatalkan',
        published: 'Acara gagal diterbitkan',
        draft: 'Acara gagal dikembalikan ke Draf',
        finished: 'Acara gagal ditandai Selesai',
      }[statusBaru] || 'Status acara gagal diubah';

    try {
      const supabase = createClient();
      let updatedEvent = null;

      if (statusBaru === 'cancelled') {
        const alasan = alasanBatal.trim();
        const { data, error: rpcErr } = await supabase.rpc('cancel_event', {
          p_event_id: acara.id,
          p_reason: alasan,
        });
        if (rpcErr) throw rpcErr;
        updatedEvent = data;
      } else if (statusBaru === 'published') {
        const { data, error: rpcErr } = await supabase.rpc('publish_event', {
          p_event_id: acara.id,
        });
        if (rpcErr) throw rpcErr;
        updatedEvent = data;
      } else if (statusBaru === 'draft') {
        const { data, error: rpcErr } = await supabase.rpc('revert_to_draft', {
          p_event_id: acara.id,
        });
        if (rpcErr) throw rpcErr;
        updatedEvent = data;
      } else if (statusBaru === 'finished') {
        const { data, error: rpcErr } = await supabase.rpc('finish_event', {
          p_event_id: acara.id,
        });
        if (rpcErr) throw rpcErr;
        updatedEvent = data;
      } else {
        throw new Error(`Status tujuan tidak dikenal: ${statusBaru}`);
      }

      if (updatedEvent) setAcara(updatedEvent);
      setModalKonfirmasiStatus(null);
      setAlasanBatal('');
      setKonfirmasiKetikBatal('');
      setPesan({
        jenis: 'sukses',
        teks:
          statusBaru === 'draft'
            ? 'Status acara dikembalikan ke Draf.'
            : statusBaru === 'published'
            ? 'Acara berhasil diterbitkan ke publik.'
            : statusBaru === 'finished'
            ? 'Acara ditandai Selesai. Halaman feedback & evaluasi kini terbuka.'
            : `${form.name} telah dibatalkan. ${ringkasanBatal.terkonfirmasiCount} reservasi terkonfirmasi berstatus Menunggu Refund.`,
      });
      router.replace(router.asPath);
    } catch (err) {
      tampilkanGalat(setPesan, judulGagal, err);
    } finally {
      setSedangUbahStatus(false);
    }
  }

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#1C1B19] border border-[#2B2926] text-xs text-[#E8E3DA] placeholder-[#6B655D] focus:outline-none focus:border-[#E5D5BC] disabled:opacity-60 transition';
  const labelClass = 'block text-xs font-semibold text-[#D6D0C7] mb-1.5';

  return (
    <KetuaLayout
      acara={acara}
      acaraSaya={acaraSaya}
      member={member}
      profil={profil}
    >
      <div
        style={{
          background:
            'radial-gradient(25% 20% at 0% 105%, rgba(201, 169, 122, 0.05) 0%, rgba(201, 169, 122, 0.025) 40%, rgba(201, 169, 122, 0.006) 75%, rgba(201, 169, 122, 0) 100%), radial-gradient(30% 25% at 100% -5%, rgba(229, 213, 188, 0.07) 0%, rgba(229, 213, 188, 0.035) 40%, rgba(229, 213, 188, 0.0084) 75%, rgba(229, 213, 188, 0) 100%), #131312',
        }}
        className="min-h-screen text-[#F3EFEA] p-6 md:px-8 md:pb-8 md:pt-7"
      >
        <form
          onSubmit={handleSimpan}
          className="max-w-[1320px] mx-auto space-y-6"
        >
          {/* Header Halaman + Tombol Simpan Perubahan */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-3 text-[11px] font-semibold tracking-[0.12em] uppercase text-[#9D968C]">
                <span>
                  {member?.role === 'ketua' ? 'KETUA ACARA' : 'PANITIA ACARA'} ·{' '}
                  {acara.name}
                </span>
                <span className="w-8 h-px bg-[#3A3733]" />
              </div>
              <h1 className="text-[32px] font-extrabold tracking-tight text-[#F7F4EF] leading-none">
                Acara &amp; kontak
              </h1>
              <p className="text-xs text-[#8E877D] pt-1">{acara.name}</p>
            </div>

            {bolehKelola && (
              <button
                type="submit"
                disabled={sedangSimpan || isCancelled}
                className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
              >
                {sedangSimpan ? 'Menyimpan...' : 'Simpan perubahan'}
              </button>
            )}
          </div>

          {/* Notifikasi Feedback */}
          {pesan?.jenis === 'sukses' && (
            <div
              role="status"
              className="p-3.5 rounded-2xl text-xs border bg-[#16261E] border-[#264D39] text-[#A8E6C3]"
            >
              {pesan.teks}
            </div>
          )}

          {/* Grid Utama 2 Kolom (Kiri 8 Kolom, Kanan 4 Kolom) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* KOLOM KIRI */}
            <div className="lg:col-span-8 space-y-5">
              {/* Kartu 1: Info acara */}
              <section className="bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-5">
                <h2 className="text-base font-bold text-[#F5F2EC]">
                  Info acara
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="acara-kontak-nama-acara" className={labelClass}>Nama acara</label>
                    <input
                      id="acara-kontak-nama-acara"
                      type="text"
                      required
                      disabled={!bolehKelola || isCancelled}
                      value={form.name}
                      onChange={(e) => ubahField('name', e.target.value)}
                      placeholder="Bazar Kampus 2026"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="acara-kontak-lokasi" className={labelClass}>Lokasi</label>
                    <input
                      id="acara-kontak-lokasi"
                      type="text"
                      disabled={!bolehKelola || isCancelled}
                      value={form.location}
                      onChange={(e) => ubahField('location', e.target.value)}
                      placeholder="Lapangan Rektorat"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="acara-kontak-tanggal-mulai" className={labelClass}>Tanggal mulai</label>
                    <input
                      id="acara-kontak-tanggal-mulai"
                      type="date"
                      disabled={!bolehKelola || isCancelled || tanggalTerkunci}
                      value={form.start_date}
                      onChange={(e) => ubahField('start_date', e.target.value)}
                      className={`${inputClass} [color-scheme:dark]`}
                    />
                  </div>

                  <div>
                    <label htmlFor="acara-kontak-tanggal-selesai" className={labelClass}>Tanggal selesai</label>
                    <input
                      id="acara-kontak-tanggal-selesai"
                      type="date"
                      disabled={!bolehKelola || isCancelled || tanggalTerkunci}
                      value={form.end_date}
                      onChange={(e) => ubahField('end_date', e.target.value)}
                      className={`${inputClass} [color-scheme:dark]`}
                    />
                  </div>

                  <div>
                    <label htmlFor="acara-kontak-pengajuan-dibuka" className={labelClass}>Pengajuan dibuka (WIB)</label>
                    <input
                      id="acara-kontak-pengajuan-dibuka"
                      type="datetime-local"
                      disabled={!bolehKelola || isCancelled}
                      value={form.registration_opens_at}
                      onChange={(e) =>
                        ubahField('registration_opens_at', e.target.value)
                      }
                      className={`${inputClass} [color-scheme:dark]`}
                    />
                  </div>

                  <div>
                    <label htmlFor="acara-kontak-pengajuan-ditutup" className={labelClass}>Pengajuan ditutup (WIB)</label>
                    <input
                      id="acara-kontak-pengajuan-ditutup"
                      type="datetime-local"
                      disabled={!bolehKelola || isCancelled}
                      value={form.registration_closes_at}
                      onChange={(e) =>
                        ubahField('registration_closes_at', e.target.value)
                      }
                      className={`${inputClass} [color-scheme:dark]`}
                    />
                  </div>
                </div>

                {tanggalTerkunci && !isCancelled && (
                  <p className="text-[11px] text-[#8C857B] leading-relaxed">
                    Tanggal acara terkunci karena sudah ada pengajuan yang
                    disetujui.
                  </p>
                )}
              </section>

              {/* Kartu 2: Instruksi pembayaran */}
              <section className="bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-5">
                <h2 className="text-base font-bold text-[#F5F2EC]">
                  Instruksi pembayaran
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="acara-kontak-bank" className={labelClass}>Bank</label>
                    <input
                      id="acara-kontak-bank"
                      type="text"
                      disabled={!bolehKelola || isCancelled}
                      value={form.payment_bank}
                      onChange={(e) => ubahField('payment_bank', e.target.value)}
                      placeholder="Bank Mandiri"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="acara-kontak-nomor-rekening" className={labelClass}>Nomor rekening</label>
                    <input
                      id="acara-kontak-nomor-rekening"
                      type="text"
                      disabled={!bolehKelola || isCancelled}
                      value={form.payment_account_no}
                      onChange={(e) =>
                        ubahField('payment_account_no', e.target.value)
                      }
                      placeholder="123-00-0000000-0"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="acara-kontak-atas-nama" className={labelClass}>Atas nama</label>
                    <input
                      id="acara-kontak-atas-nama"
                      type="text"
                      disabled={!bolehKelola || isCancelled}
                      value={form.payment_account_name}
                      onChange={(e) =>
                        ubahField('payment_account_name', e.target.value)
                      }
                      placeholder="Panitia Bazar Kampus 2026"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="acara-kontak-tenggat-unggah-bukti" className={labelClass}>Tenggat unggah bukti</label>
                    <input
                      id="acara-kontak-tenggat-unggah-bukti"
                      type="text"
                      readOnly
                      disabled={!bolehKelola || isCancelled}
                      value={form.payment_deadline_label}
                      placeholder="2 × 24 jam sejak disetujui"
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* Kotak Ketentuan Pembatalan */}
                <div className="p-4 rounded-xl bg-[#131312] border border-[#262422] space-y-1.5">
                  <label htmlFor="acara-kontak-ketentuan-pembatalan" className="block text-[11px] font-medium text-[#8C857B]">
                    Ketentuan pembatalan (tampil di halaman bayar, email, dan
                    surat)
                  </label>
                  <textarea
                    id="acara-kontak-ketentuan-pembatalan"
                    rows={2}
                    disabled={!bolehKelola || isCancelled}
                    value={form.payment_instructions}
                    onChange={(e) =>
                      ubahField('payment_instructions', e.target.value)
                    }
                    className="w-full bg-transparent text-xs text-[#E8E3DA] leading-relaxed focus:outline-none resize-none"
                  />
                </div>
              </section>

              {/* Kartu 2b: Tanda tangan & cap surat (K02) */}
              <section className="bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-5">
                <h2 className="text-base font-bold text-[#F5F2EC]">
                  Tanda tangan &amp; cap surat
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="acara-kontak-nama-penandatangan" className={labelClass}>Nama penandatangan</label>
                    <input
                      id="acara-kontak-nama-penandatangan"
                      type="text"
                      disabled={!bolehKelola || isCancelled}
                      value={form.signer_name}
                      onChange={(e) => ubahField('signer_name', e.target.value)}
                      placeholder="Dimas Prasetyo"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="acara-kontak-jabatan-penandatangan" className={labelClass}>Jabatan penandatangan</label>
                    <input
                      id="acara-kontak-jabatan-penandatangan"
                      type="text"
                      disabled={!bolehKelola || isCancelled}
                      value={form.signer_title}
                      onChange={(e) => ubahField('signer_title', e.target.value)}
                      placeholder="Ketua Panitia, Bazar Kampus 2027"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="acara-kontak-tanda-tangan" className={labelClass}>
                      Tanda tangan (PNG, maks 1 MB)
                    </label>
                    <input
                      id="acara-kontak-tanda-tangan"
                      type="file"
                      accept="image/png"
                      disabled={
                        !bolehKelola || isCancelled || sedangUnggahDokumen.ttd
                      }
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUnggahDokumenSurat('ttd', file);
                        e.target.value = '';
                      }}
                      className={inputClass}
                    />
                    <p className="text-[11px] text-[#8C857B] mt-1.5">
                      {sedangUnggahDokumen.ttd
                        ? 'Mengunggah tanda tangan...'
                        : acara.signature_path
                        ? `Sudah diunggah (${acara.signature_path})`
                        : 'Belum diunggah (surat terbit tanpa gambar tanda tangan)'}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="acara-kontak-cap-panitia" className={labelClass}>
                      Cap panitia (PNG, maks 1 MB)
                    </label>
                    <input
                      id="acara-kontak-cap-panitia"
                      type="file"
                      accept="image/png"
                      disabled={
                        !bolehKelola || isCancelled || sedangUnggahDokumen.cap
                      }
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUnggahDokumenSurat('cap', file);
                        e.target.value = '';
                      }}
                      className={inputClass}
                    />
                    <p className="text-[11px] text-[#8C857B] mt-1.5">
                      {sedangUnggahDokumen.cap
                        ? 'Mengunggah cap panitia...'
                        : acara.stamp_path
                        ? `Sudah diunggah (${acara.stamp_path})`
                        : 'Belum diunggah (memakai cap buatan sistem)'}
                    </p>
                  </div>
                </div>
              </section>
            </div>

            {/* KOLOM KANAN */}
            <div className="lg:col-span-4 space-y-5">
              {/* Kartu 3: Kontak resmi */}
              <section className="bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-4">
                <h2 className="text-base font-bold text-[#F5F2EC]">
                  Kontak resmi
                </h2>

                <div>
                  <label htmlFor="acara-kontak-nama-kontak" className={labelClass}>Nama kontak</label>
                  <input
                    id="acara-kontak-nama-kontak"
                    type="text"
                    disabled={!bolehKelola || isCancelled}
                    value={form.contact_name}
                    onChange={(e) => ubahField('contact_name', e.target.value)}
                    placeholder="Salsa Nabila"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="acara-kontak-whatsapp" className={labelClass}>WhatsApp</label>
                  <input
                    id="acara-kontak-whatsapp"
                    type="text"
                    disabled={!bolehKelola || isCancelled}
                    value={form.contact_whatsapp}
                    onChange={(e) =>
                      ubahField('contact_whatsapp', e.target.value)
                    }
                    placeholder="0812-0000-1234"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="acara-kontak-email" className={labelClass}>Email</label>
                  <input
                    id="acara-kontak-email"
                    type="email"
                    disabled={!bolehKelola || isCancelled}
                    value={form.contact_email}
                    onChange={(e) =>
                      ubahField('contact_email', e.target.value)
                    }
                    placeholder="bazar@kampus.ac.id"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="acara-kontak-jam-layanan" className={labelClass}>Jam layanan</label>
                  <input
                    id="acara-kontak-jam-layanan"
                    type="text"
                    disabled={!bolehKelola || isCancelled}
                    value={form.service_hours}
                    onChange={(e) =>
                      ubahField('service_hours', e.target.value)
                    }
                    placeholder="Senin–Jumat, 09.00–17.00"
                    className={inputClass}
                  />
                </div>

                <div className="flex items-start gap-2.5 pt-1 text-[11px] text-[#8C857B] leading-relaxed">
                  <svg
                    className="w-4 h-4 shrink-0 mt-0.5 text-[#8C857B]"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"
                    />
                  </svg>
                  <span>
                    Tombol Hubungi panitia muncul di halaman acara dan halaman
                    bayar.
                  </span>
                </div>
              </section>

              {/* Kartu 4: Status acara */}
              <section className="bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-5">
                <h2 className="text-base font-bold text-[#F5F2EC]">
                  Status acara
                </h2>

                {/* Stepper Vertikal Status */}
                <div className="relative pl-5 space-y-5">
                  <div className="absolute left-[4.5px] top-2 bottom-2 w-px bg-[#2E2C29]" />

                  {/* Tahap 1: Draf */}
                  <div className="relative">
                    <span
                      className={`absolute -left-5 top-1 w-2.5 h-2.5 rounded-full ${
                        isDraft || isPublished || isCompleted
                          ? 'bg-[#73C99E]'
                          : 'bg-[#4A4640]'
                      }`}
                    />
                    <p
                      className={`text-xs font-bold ${
                        isDraft ? 'text-[#F5F2EC]' : 'text-[#D6D0C7]'
                      }`}
                    >
                      Draf
                    </p>
                  </div>

                  {/* Tahap 2: Terbit */}
                  <div className="relative">
                    <span
                      className={`absolute -left-5 top-1 w-2.5 h-2.5 rounded-full ${
                        isPublished
                          ? 'bg-[#E5D5BC] ring-4 ring-[#E5D5BC]/15'
                          : isCompleted
                          ? 'bg-[#73C99E]'
                          : 'bg-[#4A4640]'
                      }`}
                    />
                    <p
                      className={`text-xs font-bold ${
                        isPublished ? 'text-[#F5F2EC]' : 'text-[#8C857B]'
                      }`}
                    >
                      Terbit
                    </p>
                    {(isPublished || isCompleted) && tanggalTerbit && (
                      <p className="text-[11px] text-[#8C857B] mt-0.5">
                        Terbit sejak {tanggalTerbit}
                      </p>
                    )}
                  </div>

                  {/* Tahap 3: Selesai */}
                  <div className="relative">
                    <span
                      className={`absolute -left-5 top-1 w-2.5 h-2.5 rounded-full ${
                        isCompleted
                          ? 'bg-[#73C99E] ring-4 ring-[#73C99E]/15'
                          : 'bg-[#3D3A36]'
                      }`}
                    />
                    <p
                      className={`text-xs font-bold ${
                        isCompleted ? 'text-[#F5F2EC]' : 'text-[#9D968C]'
                      }`}
                    >
                      Selesai
                    </p>
                    <p className="text-[11px] text-[#9D968C] mt-0.5">
                      Buka feedback &amp; evaluasi
                    </p>
                  </div>
                </div>

                {/* Kotak Kembali ke Draf (atau Terbitkan jika masih Draf) */}
                {bolehKelola && !isCancelled && (
                  <>
                    {isDraft ? (
                      <div className="p-4 rounded-xl bg-[#131312] border border-[#262422] space-y-2.5">
                        <button
                          type="button"
                          onClick={() => handleUbahStatus('published')}
                          disabled={sedangUbahStatus}
                          className="px-4 py-2 rounded-lg bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
                        >
                          Terbitkan Acara
                        </button>
                        <p className="text-[11px] text-[#8C857B] leading-relaxed">
                          Acara akan tampil di halaman publik dan vendor dapat
                          mulai mengajukan booth.
                        </p>
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-[#131312] border border-[#262422] space-y-2.5">
                        <button
                          type="button"
                          onClick={() => handleUbahStatus('draft')}
                          disabled={
                            denahTerkunci || isCompleted || sedangUbahStatus
                          }
                          className="px-4 py-2 rounded-lg bg-[#24221F] border border-[#34312D] text-xs font-semibold text-[#9D968C] hover:text-[#F3EFEA] disabled:opacity-60 disabled:cursor-not-allowed transition"
                        >
                          Kembali ke Draf
                        </button>
                        <p className="text-[11px] text-[#9D968C] leading-relaxed">
                          {denahTerkunci
                            ? 'Tidak tersedia: sudah ada pengajuan yang disetujui, denah terkunci.'
                            : isCompleted
                            ? 'Acara sudah selesai dan tidak dapat dikembalikan ke draf.'
                            : 'Tersedia selama belum ada pengajuan booth yang disetujui.'}
                        </p>
                      </div>
                    )}

                    {/* Tombol Tandai Selesai & Batalkan acara */}
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setModalKonfirmasiStatus({
                            status: 'finished',
                            judul: 'Tandai Acara Selesai?',
                            deskripsi:
                              'Pendaftaran dan transaksi baru akan ditutup, dan halaman feedback & evaluasi pasca-acara akan dibuka.',
                          })
                        }
                        disabled={
                          isCompleted || sedangUbahStatus || belumBisaSelesai
                        }
                        className="py-2.5 px-3 rounded-xl bg-[#252320] border border-[#35322E] text-xs font-bold text-[#F3EFEA] hover:bg-[#2E2B27] disabled:opacity-40 transition"
                      >
                        Tandai Selesai
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setAlasanBatal('');
                          setKonfirmasiKetikBatal('');
                          setModalKonfirmasiStatus({ status: 'cancelled' });
                        }}
                        disabled={isCompleted || sedangUbahStatus}
                        className="py-2.5 px-3 rounded-xl bg-[#381E1F] border border-[#542B2D] text-xs font-bold text-[#F2A7A7] hover:bg-[#452425] disabled:opacity-40 transition"
                      >
                        Batalkan acara
                      </button>
                    </div>

                    {!isCompleted && belumBisaSelesai && (
                      <p className="text-[11px] text-[#E8C587] leading-relaxed">
                        Belum bisa ditandai Selesai: masih ada{' '}
                        {pengajuanBelumTuntas.join(', ')}. Tuntaskan dulu di
                        halaman Pengajuan dan Pembayaran.
                      </p>
                    )}

                    {/* Peringatan Pembatalan di Bawah Tombol */}
                    <p className="text-[11px] text-[#D97878] leading-relaxed">
                      Membatalkan acara menghentikan pengajuan dan pembayaran
                      baru. {ringkasanBatal.terkonfirmasiCount} reservasi
                      terkonfirmasi akan berstatus Menunggu Refund.
                    </p>
                  </>
                )}

                {isCancelled && (
                  <div className="p-3.5 rounded-xl bg-[#331B1C] border border-[#592B2D] text-xs text-[#F28B8B]">
                    Acara ini telah dibatalkan.
                    {acara.cancelled_reason && (
                      <span className="block text-[11px] text-[#E6A1A1] mt-1">
                        Alasan: {acara.cancelled_reason}
                      </span>
                    )}
                  </div>
                )}
              </section>
            </div>
          </div>
        </form>

        {/* ================================================================= */}
        {/* MODAL 1: KONFIRMASI TANDAI SELESAI                                */}
        {/* ================================================================= */}
        {modalKonfirmasiStatus &&
          modalKonfirmasiStatus.status === 'finished' && (
            <BingkaiDialog
              idJudul="judul-status"
              onTutup={tutupModalStatus}
              terkunci={sedangUbahStatus}
              className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            >
              <div className="bg-[#191816] border border-[#2B2927] rounded-2xl max-w-md w-full p-6 space-y-4 text-[#F3EFEA]">
                <h3 id="judul-status" className="text-base font-bold">
                  {modalKonfirmasiStatus.judul}
                </h3>
                <p className="text-xs text-[#9D968C] leading-relaxed">
                  {modalKonfirmasiStatus.deskripsi}
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={tutupModalStatus}
                    disabled={sedangUbahStatus}
                    className="px-4 py-2 rounded-xl border border-[#2E2C29] text-xs font-medium text-[#B8B1A6]"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUbahStatus('finished')}
                    disabled={sedangUbahStatus}
                    className="px-4 py-2 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold disabled:opacity-40"
                  >
                    {sedangUbahStatus ? 'Memproses...' : 'Ya, Tandai Selesai'}
                  </button>
                </div>
              </div>
            </BingkaiDialog>
          )}

        {/* ================================================================= */}
        {/* MODAL 2: KONFIRMASI BATALKAN ACARA                                */}
        {/* ================================================================= */}
        {modalKonfirmasiStatus &&
          modalKonfirmasiStatus.status === 'cancelled' && (
            <BingkaiDialog
              idJudul="judul-status"
              onTutup={tutupModalStatus}
              terkunci={sedangUbahStatus}
              className="fixed inset-0 z-50 bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (bisaKonfirmasiBatal) handleUbahStatus('cancelled');
                }}
                className="bg-[#1D1B18] border border-[#332F2A] rounded-3xl max-w-md w-full p-6 md:p-7 space-y-5 text-[#F3EFEA] shadow-[0_24px_60px_rgba(0,0,0,0.7)]"
              >
                {/* Ikon Peringatan Segitiga Merah */}
                <div className="w-10 h-10 rounded-full bg-[#361D1E] border border-[#592B2D] flex items-center justify-center text-[#F26B6B]">
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  >
                    <path
                      d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <line
                      x1="12"
                      y1="9"
                      x2="12"
                      y2="13"
                      strokeLinecap="round"
                    />
                    <line
                      x1="12"
                      y1="17"
                      x2="12.01"
                      y2="17"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                {/* Judul & Penjelasan */}
                <div className="space-y-2">
                  <h3
                    id="judul-status"
                    className="text-2xl font-extrabold text-[#F7F4EF] tracking-tight leading-snug"
                  >
                    Batalkan {form.name}?
                  </h3>
                  <p className="text-xs text-[#9D968C] leading-relaxed">
                    Tindakan ini tidak bisa dibatalkan. Pengajuan dan pembayaran
                    baru berhenti. Tenant yang sudah lunas mendapat refund penuh
                    dan diminta mengisi rekening.
                  </p>
                </div>

                {/* Kartu Rincian Dampak Pembatalan */}
                <div className="p-4 rounded-2xl bg-[#271818] border border-[#4D2627] space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#F4A6A6]">
                      {ringkasanBatal.terkonfirmasiCount} tenant Terkonfirmasi
                    </span>
                    <span className="font-semibold text-[#F7D7D7] text-right">
                      → Menunggu Refund, total{' '}
                      {formatRupiah(ringkasanBatal.totalRefund)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#F4A6A6]">
                      {ringkasanBatal.menungguReviewBayarCount} Menunggu Review
                      / Pembayaran
                    </span>
                    <span className="text-[#D4A3A3] text-right">
                      → Dibatalkan
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#F4A6A6]">
                      {ringkasanBatal.sedangDiverifikasiCount} Sedang
                      Diverifikasi
                    </span>
                    <span className="text-[#D4A3A3] text-right">
                      → cek dana dulu, masuk = Refund
                    </span>
                  </div>
                </div>

                {/* Input Alasan Pembatalan */}
                <div className="space-y-2">
                  <label htmlFor="acara-kontak-alasan-pembatalan" className="block text-xs font-bold text-[#EAE5DC]">
                    Alasan pembatalan (dikirim ke semua tenant)
                  </label>
                  <textarea
                    id="acara-kontak-alasan-pembatalan"
                    rows={3}
                    required
                    placeholder="Tuliskan alasan pembatalan acara untuk seluruh tenant..."
                    value={alasanBatal}
                    onChange={(e) => setAlasanBatal(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#131211] border border-[#34302A] text-xs text-[#F3EFEA] leading-relaxed focus:outline-none focus:border-[#E5D5BC]"
                  />
                </div>

                {/* Input Konfirmasi Ketik BATALKAN */}
                <div className="space-y-2">
                  <label htmlFor="acara-kontak-ketik-batalkan-untuk-melanjutkan" className="block text-xs font-bold text-[#EAE5DC]">
                    Ketik BATALKAN untuk melanjutkan
                  </label>
                  <input
                    id="acara-kontak-ketik-batalkan-untuk-melanjutkan"
                    type="text"
                    required
                    placeholder="BATALKAN"
                    value={konfirmasiKetikBatal}
                    onChange={(e) => setKonfirmasiKetikBatal(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#131211] border border-[#34302A] text-xs font-semibold tracking-wider text-[#F3EFEA] uppercase focus:outline-none focus:border-[#EF5350]"
                  />
                </div>

                {/* Tombol Kembali & Batalkan Acara */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    disabled={sedangUbahStatus}
                    onClick={tutupModalStatus}
                    className="py-2.5 px-4 rounded-xl bg-[#272420] border border-[#38342E] text-xs font-bold text-[#E8E3DA] hover:bg-[#312D28] transition disabled:opacity-40"
                  >
                    Kembali
                  </button>
                  <button
                    type="submit"
                    disabled={!bisaKonfirmasiBatal}
                    className="py-2.5 px-4 rounded-xl bg-[#EF5350] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-35 transition"
                  >
                    {sedangUbahStatus ? 'Membatalkan...' : 'Batalkan acara'}
                  </button>
                </div>
              </form>
            </BingkaiDialog>
          )}
      </div>
      <PopupGalat pesan={pesan} onTutup={() => setPesan(null)} />
    </KetuaLayout>
  );
}