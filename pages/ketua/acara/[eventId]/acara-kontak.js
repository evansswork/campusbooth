import { useState } from 'react';
import { useRouter } from 'next/router';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';

function formatTanggalPendek(isoString) {
  if (!isoString) return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function toInputDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return String(isoString).slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function toInputDateTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export async function getServerSideProps(context) {
  const auth = await requireUser(context);
  if (auth.redirect) return auth;

  const { supabase, claims } = auth;
  const { eventId } = context.params;
  const userId = claims.sub;

  const [{ data: profil }, { data: acaraSaya }] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, email')
      .eq('id', userId)
      .single(),
    supabase
      .from('event_members')
      .select('role, can_edit_map, can_verify_payment, events(id, slug, name, status)')
      .eq('user_id', userId),
  ]);

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    eventId
  );

  const queryAcara = supabase.from('events').select('*');
  const { data: acara, error: errAcara } = isUuid
    ? await queryAcara.eq('id', eventId).single()
    : await queryAcara.eq('slug', eventId).single();

  if (errAcara || !acara) {
    return { notFound: true };
  }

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

  // Cek jumlah pengajuan disetujui & reservasi terkonfirmasi untuk aturan kunci status
  const { data: daftarPengajuan } = await supabase
    .from('applications')
    .select('id, status')
    .eq('event_id', acara.id);

  const statusDisetujui = ['approved', 'accepted', 'paid', 'confirmed', 'completed'];
  const statusTerkonfirmasi = ['paid', 'confirmed', 'completed'];

  const jumlahDisetujui = (daftarPengajuan || []).filter((p) =>
    statusDisetujui.includes(String(p.status || '').toLowerCase())
  ).length;

  const jumlahTerkonfirmasi = (daftarPengajuan || []).filter((p) =>
    statusTerkonfirmasi.includes(String(p.status || '').toLowerCase())
  ).length;

  return {
    props: {
      acara,
      acaraSaya: acaraSaya || [],
      member,
      profil: profil || { full_name: 'Ketua', email: claims.email || '' },
      jumlahDisetujui,
      jumlahTerkonfirmasi,
    },
  };
}

export default function AcaraKontakPage({
  acara: acaraAwal,
  acaraSaya,
  member,
  profil,
  jumlahDisetujui = 0,
  jumlahTerkonfirmasi = 0,
}) {
  const router = useRouter();
  const [acara, setAcara] = useState(acaraAwal);
  const bolehKelola = member?.role === 'ketua';

  const [form, setForm] = useState({
    name: acaraAwal.name || '',
    location: acaraAwal.location || acaraAwal.venue || '',
    start_date: toInputDate(acaraAwal.start_date),
    end_date: toInputDate(acaraAwal.end_date),
    registration_open: toInputDateTime(
      acaraAwal.registration_open || acaraAwal.registration_start
    ),
    registration_deadline: toInputDateTime(
      acaraAwal.registration_deadline || acaraAwal.registration_end
    ),
    bank_name: acaraAwal.bank_name || '',
    bank_account_number:
      acaraAwal.bank_account_number || acaraAwal.account_number || '',
    bank_account_name:
      acaraAwal.bank_account_name || acaraAwal.account_holder || '',
    payment_deadline_label:
      acaraAwal.payment_deadline_label || '2 × 24 jam sejak disetujui',
    cancellation_policy:
      acaraAwal.cancellation_policy ||
      'Tidak ada pengembalian dana jika tenant mengundurkan diri. Pengembalian penuh jika panitia membatalkan acara.',
    contact_name: acaraAwal.contact_name || '',
    contact_whatsapp:
      acaraAwal.contact_whatsapp || acaraAwal.contact_phone || '',
    contact_email: acaraAwal.contact_email || '',
    service_hours:
      acaraAwal.service_hours || 'Senin–Jumat, 09.00–17.00',
  });

  const [sedangSimpan, setSedangSimpan] = useState(false);
  const [sedangUbahStatus, setSedangUbahStatus] = useState(false);
  const [modalKonfirmasiStatus, setModalKonfirmasiStatus] = useState(null);
  const [pesan, setPesan] = useState(null);

  const statusSaatIni = String(acara.status || 'draft').toLowerCase();
  const isDraft = statusSaatIni === 'draft';
  const isPublished = ['published', 'active', 'open'].includes(statusSaatIni);
  const isCompleted = ['completed', 'finished', 'closed'].includes(statusSaatIni);
  const isCancelled = statusSaatIni === 'cancelled';

  const denahTerkunci = jumlahDisetujui > 0 || Boolean(acara.is_map_locked);
  const tanggalTerbit = formatTanggalPendek(
    acara.published_at || acara.created_at
  );

  function ubahField(key, val) {
    setForm((prev) => ({ ...prev, [key]: val }));
  }

  async function handleSimpan(e) {
    e.preventDefault();
    if (!bolehKelola) return;

    setSedangSimpan(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const payload = {
        name: form.name.trim(),
        location: form.location.trim(),
        start_date: form.start_date || null,
        end_date: form.end_date || null,
        registration_open: form.registration_open
          ? new Date(form.registration_open).toISOString()
          : null,
        registration_deadline: form.registration_deadline
          ? new Date(form.registration_deadline).toISOString()
          : null,
        bank_name: form.bank_name.trim(),
        bank_account_number: form.bank_account_number.trim(),
        bank_account_name: form.bank_account_name.trim(),
        payment_deadline_label: form.payment_deadline_label.trim(),
        cancellation_policy: form.cancellation_policy.trim(),
        contact_name: form.contact_name.trim(),
        contact_whatsapp: form.contact_whatsapp.trim(),
        contact_email: form.contact_email.trim(),
        service_hours: form.service_hours.trim(),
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
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal menyimpan perubahan acara.',
      });
    } finally {
      setSedangSimpan(false);
    }
  }

  async function handleUbahStatus(statusBaru) {
    if (!bolehKelola) return;

    setSedangUbahStatus(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const updateFields = { status: statusBaru };
      if (statusBaru === 'published' && !acara.published_at) {
        updateFields.published_at = new Date().toISOString();
      }

      const { data, error } = await supabase
        .from('events')
        .update(updateFields)
        .eq('id', acara.id)
        .select('*')
        .single();

      if (error) throw error;

      // Jika acara dibatalkan, ubah reservasi terkonfirmasi menjadi waiting_refund
      if (statusBaru === 'cancelled' && jumlahTerkonfirmasi > 0) {
        await supabase
          .from('applications')
          .update({ status: 'waiting_refund' })
          .eq('event_id', acara.id)
          .in('status', ['paid', 'confirmed', 'completed']);
      }

      if (data) setAcara(data);
      setModalKonfirmasiStatus(null);
      setPesan({
        jenis: 'sukses',
        teks:
          statusBaru === 'draft'
            ? 'Status acara dikembalikan ke Draf.'
            : statusBaru === 'published'
            ? 'Acara berhasil diterbitkan ke publik.'
            : statusBaru === 'completed'
            ? 'Acara ditandai Selesai. Halaman feedback & evaluasi kini terbuka.'
            : 'Acara telah dibatalkan.',
      });
      router.replace(router.asPath);
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal mengubah status acara.',
      });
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
        className="min-h-screen text-[#F3EFEA] p-6 md:p-8"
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
                disabled={sedangSimpan}
                className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
              >
                {sedangSimpan ? 'Menyimpan...' : 'Simpan perubahan'}
              </button>
            )}
          </div>

          {/* Notifikasi Feedback */}
          {pesan && (
            <div
              className={`p-3.5 rounded-2xl text-xs border ${
                pesan.jenis === 'error'
                  ? 'bg-[#2A1717] border-[#612828] text-[#F5B7B7]'
                  : 'bg-[#16261E] border-[#264D39] text-[#A8E6C3]'
              }`}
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
                    <label className={labelClass}>Nama acara</label>
                    <input
                      type="text"
                      required
                      disabled={!bolehKelola}
                      value={form.name}
                      onChange={(e) => ubahField('name', e.target.value)}
                      placeholder="Bazar Kampus 2026"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Lokasi</label>
                    <input
                      type="text"
                      disabled={!bolehKelola}
                      value={form.location}
                      onChange={(e) => ubahField('location', e.target.value)}
                      placeholder="Lapangan Rektorat"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Tanggal mulai</label>
                    <input
                      type="date"
                      disabled={!bolehKelola}
                      value={form.start_date}
                      onChange={(e) => ubahField('start_date', e.target.value)}
                      className={`${inputClass} [color-scheme:dark]`}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Tanggal selesai</label>
                    <input
                      type="date"
                      disabled={!bolehKelola}
                      value={form.end_date}
                      onChange={(e) => ubahField('end_date', e.target.value)}
                      className={`${inputClass} [color-scheme:dark]`}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Pengajuan dibuka</label>
                    <input
                      type="datetime-local"
                      disabled={!bolehKelola}
                      value={form.registration_open}
                      onChange={(e) =>
                        ubahField('registration_open', e.target.value)
                      }
                      className={`${inputClass} [color-scheme:dark]`}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Pengajuan ditutup</label>
                    <input
                      type="datetime-local"
                      disabled={!bolehKelola}
                      value={form.registration_deadline}
                      onChange={(e) =>
                        ubahField('registration_deadline', e.target.value)
                      }
                      className={`${inputClass} [color-scheme:dark]`}
                    />
                  </div>
                </div>
              </section>

              {/* Kartu 2: Instruksi pembayaran */}
              <section className="bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-5">
                <h2 className="text-base font-bold text-[#F5F2EC]">
                  Instruksi pembayaran
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Bank</label>
                    <input
                      type="text"
                      disabled={!bolehKelola}
                      value={form.bank_name}
                      onChange={(e) => ubahField('bank_name', e.target.value)}
                      placeholder="Bank Mandiri"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Nomor rekening</label>
                    <input
                      type="text"
                      disabled={!bolehKelola}
                      value={form.bank_account_number}
                      onChange={(e) =>
                        ubahField('bank_account_number', e.target.value)
                      }
                      placeholder="123-00-0000000-0"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Atas nama</label>
                    <input
                      type="text"
                      disabled={!bolehKelola}
                      value={form.bank_account_name}
                      onChange={(e) =>
                        ubahField('bank_account_name', e.target.value)
                      }
                      placeholder="Panitia Bazar Kampus 2026"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Tenggat unggah bukti</label>
                    <input
                      type="text"
                      disabled={!bolehKelola}
                      value={form.payment_deadline_label}
                      onChange={(e) =>
                        ubahField('payment_deadline_label', e.target.value)
                      }
                      placeholder="2 × 24 jam sejak disetujui"
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* Kotak Ketentuan Pembatalan */}
                <div className="p-4 rounded-xl bg-[#131312] border border-[#262422] space-y-1.5">
                  <label className="block text-[11px] font-medium text-[#8C857B]">
                    Ketentuan pembatalan (tampil di halaman bayar, email, dan
                    surat)
                  </label>
                  <textarea
                    rows={2}
                    disabled={!bolehKelola}
                    value={form.cancellation_policy}
                    onChange={(e) =>
                      ubahField('cancellation_policy', e.target.value)
                    }
                    className="w-full bg-transparent text-xs text-[#E8E3DA] leading-relaxed focus:outline-none resize-none"
                  />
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
                  <label className={labelClass}>Nama kontak</label>
                  <input
                    type="text"
                    disabled={!bolehKelola}
                    value={form.contact_name}
                    onChange={(e) => ubahField('contact_name', e.target.value)}
                    placeholder="Salsa Nabila"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>WhatsApp</label>
                  <input
                    type="text"
                    disabled={!bolehKelola}
                    value={form.contact_whatsapp}
                    onChange={(e) =>
                      ubahField('contact_whatsapp', e.target.value)
                    }
                    placeholder="0812-0000-1234"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Email</label>
                  <input
                    type="email"
                    disabled={!bolehKelola}
                    value={form.contact_email}
                    onChange={(e) =>
                      ubahField('contact_email', e.target.value)
                    }
                    placeholder="bazar@kampus.ac.id"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Jam layanan</label>
                  <input
                    type="text"
                    disabled={!bolehKelola}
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
                        isCompleted ? 'text-[#F5F2EC]' : 'text-[#6E6860]'
                      }`}
                    >
                      Selesai
                    </p>
                    <p className="text-[11px] text-[#6E6860] mt-0.5">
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
                        <p className="text-[11px] text-[#7D766D] leading-relaxed">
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
                            status: 'completed',
                            judul: 'Tandai Acara Selesai?',
                            deskripsi:
                              'Pendaftaran dan transaksi baru akan ditutup, dan halaman feedback & evaluasi pasca-acara akan dibuka.',
                          })
                        }
                        disabled={isCompleted || sedangUbahStatus}
                        className="py-2.5 px-3 rounded-xl bg-[#252320] border border-[#35322E] text-xs font-bold text-[#F3EFEA] hover:bg-[#2E2B27] disabled:opacity-40 transition"
                      >
                        Tandai Selesai
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setModalKonfirmasiStatus({
                            status: 'cancelled',
                            judul: 'Batalkan Acara Ini?',
                            deskripsi: `Membatalkan acara akan menghentikan seluruh pengajuan dan pembayaran baru.${
                              jumlahTerkonfirmasi > 0
                                ? ` Sebanyak ${jumlahTerkonfirmasi} reservasi terkonfirmasi akan otomatis berubah status menjadi Menunggu Refund.`
                                : ''
                            }`,
                          })
                        }
                        disabled={isCompleted || sedangUbahStatus}
                        className="py-2.5 px-3 rounded-xl bg-[#381E1F] border border-[#542B2D] text-xs font-bold text-[#F2A7A7] hover:bg-[#452425] disabled:opacity-40 transition"
                      >
                        Batalkan acara
                      </button>
                    </div>

                    {/* Peringatan Pembatalan di Bawah Tombol */}
                    <p className="text-[11px] text-[#D97878] leading-relaxed">
                      Membatalkan acara menghentikan pengajuan dan pembayaran
                      baru. {jumlahTerkonfirmasi} reservasi terkonfirmasi akan
                      berstatus Menunggu Refund.
                    </p>
                  </>
                )}

                {isCancelled && (
                  <div className="p-3.5 rounded-xl bg-[#331B1C] border border-[#592B2D] text-xs text-[#F28B8B]">
                    Acara ini telah dibatalkan.
                  </div>
                )}
              </section>
            </div>
          </div>
        </form>

        {/* Modal Konfirmasi Ubah Status (Selesai / Batalkan) */}
        {modalKonfirmasiStatus && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <div className="bg-[#191816] border border-[#2B2927] rounded-2xl max-w-md w-full p-6 space-y-4 text-[#F3EFEA]">
              <h3 className="text-base font-bold">
                {modalKonfirmasiStatus.judul}
              </h3>
              <p className="text-xs text-[#9D968C] leading-relaxed">
                {modalKonfirmasiStatus.deskripsi}
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalKonfirmasiStatus(null)}
                  className="px-4 py-2 rounded-xl border border-[#2E2C29] text-xs font-medium text-[#B8B1A6]"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleUbahStatus(modalKonfirmasiStatus.status)
                  }
                  disabled={sedangUbahStatus}
                  className={`px-4 py-2 rounded-xl text-xs font-bold ${
                    modalKonfirmasiStatus.status === 'cancelled'
                      ? 'bg-[#D94A4A] text-white'
                      : 'bg-[#E5D5BC] text-[#171614]'
                  } disabled:opacity-40`}
                >
                  {sedangUbahStatus ? 'Memproses...' : 'Ya, Lanjutkan'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </KetuaLayout>
  );
}