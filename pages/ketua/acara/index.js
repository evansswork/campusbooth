import { useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';

const FORM_KOSONG = {
  name: '',
  location: '',
  start_date: '',
  end_date: '',
  description: '',
  registration_start: '',
  registration_end: '',
  payment_bank: '',
  payment_account_no: '',
  payment_account_name: '',
  contact_name: '',
  contact_phone: '',
  terms_conditions: '',
};

function formatTanggalPendek(tanggalStr) {
  if (!tanggalStr) return '-';
  const d = new Date(tanggalStr);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
  });
}

function formatRentangTanggal(startStr, endStr) {
  if (!startStr) return 'tanggal belum diisi';
  const s = new Date(startStr);
  const e = endStr ? new Date(endStr) : s;
  if (Number.isNaN(s.getTime())) return 'tanggal belum diisi';

  const hariMulai = s.getDate();
  const hariSelesai = e.getDate();
  const bulanTahun = e.toLocaleDateString('id-ID', {
    month: 'short',
    year: 'numeric',
  });

  if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()) {
    if (hariMulai === hariSelesai) return `${hariMulai} ${bulanTahun}`;
    return `${hariMulai}–${hariSelesai} ${bulanTahun}`;
  }
  return `${formatTanggalPendek(startStr)} – ${hariSelesai} ${bulanTahun}`;
}

export async function getServerSideProps(context) {
  const auth = await requireUser(context);
  if (auth.redirect) return auth;

  const { supabase, claims } = auth;
  const userId = claims.sub;

  const [{ data: profil }, { data: keanggotaan }] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, email')
      .eq('id', userId)
      .single(),
    supabase
      .from('event_members')
      .select('role, events(*)')
      .eq('user_id', userId),
  ]);

  const daftarAcaraRaw = (keanggotaan || [])
    .filter((m) => m.events)
    .map((m) => ({
      ...m.events,
      member_role: m.role,
    }));

  const eventIds = daftarAcaraRaw.map((e) => e.id);

  const [{ data: booths }, { data: applications }, { data: feedbacks }] =
    eventIds.length > 0
      ? await Promise.all([
          supabase
            .from('booths')
            .select('id, event_id')
            .in('event_id', eventIds),
          supabase
            .from('applications')
            .select('id, event_id, status')
            .in('event_id', eventIds)
            .eq('status', 'confirmed'),
          supabase
            .from('event_feedback')
            .select('id, event_id')
            .in('event_id', eventIds),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }];

  const daftarAcara = daftarAcaraRaw.map((ev) => {
    const totalBooth = (booths || []).filter((b) => b.event_id === ev.id).length;
    const terpakaiBooth = (applications || []).filter(
      (a) => a.event_id === ev.id
    ).length;
    const totalFeedback = (feedbacks || []).filter(
      (f) => f.event_id === ev.id
    ).length;

    return {
      ...ev,
      totalBooth,
      terpakaiBooth,
      totalFeedback,
    };
  });

  return {
    props: {
      profil: profil || { full_name: 'Ketua Acara', email: claims.email || '' },
      daftarAcaraAwal: daftarAcara,
    },
  };
}

export default function AcaraSayaKetuaPage({ profil, daftarAcaraAwal = [] }) {
  const router = useRouter();
  const [daftarAcara, setDaftarAcara] = useState(daftarAcaraAwal);
  const [dropdownBuka, setDropdownBuka] = useState(false);

  const drafDefault =
    daftarAcaraAwal.find((a) => a.status === 'draft') || null;

  const [selectedDrafId, setSelectedDrafId] = useState(drafDefault?.id || null);
  const [stepWizard, setStepWizard] = useState(1);
  const [sedangSimpan, setSedangSimpan] = useState(false);
  const [pesan, setPesan] = useState(null);
  const [form, setForm] = useState(FORM_KOSONG);

  const acaraDrafAktif = useMemo(() => {
    return (
      daftarAcara.find((a) => a.id === selectedDrafId && a.status === 'draft') ||
      null
    );
  }, [daftarAcara, selectedDrafId]);

  function pilihAcaraDraf(ev) {
    setSelectedDrafId(ev.id);
    setStepWizard(1);
    setPesan(null);
    setForm(FORM_KOSONG);
  }

  function bangunPayloadUpdate() {
    const payload = {};
    if (form.name.trim()) payload.name = form.name.trim();
    if (form.location.trim()) payload.location = form.location.trim();
    if (form.start_date) payload.start_date = form.start_date;
    if (form.end_date) payload.end_date = form.end_date;
    if (form.description.trim()) payload.description = form.description.trim();
    if (form.registration_start)
      payload.registration_start = form.registration_start;
    if (form.registration_end) payload.registration_end = form.registration_end;
    if (form.payment_bank.trim())
      payload.payment_bank = form.payment_bank.trim();
    if (form.payment_account_no.trim())
      payload.payment_account_no = form.payment_account_no.trim();
    if (form.payment_account_name.trim())
      payload.payment_account_name = form.payment_account_name.trim();
    if (form.contact_name.trim())
      payload.contact_name = form.contact_name.trim();
    if (form.contact_phone.trim())
      payload.contact_phone = form.contact_phone.trim();
    if (form.terms_conditions.trim())
      payload.terms_conditions = form.terms_conditions.trim();
    return payload;
  }

  async function handleSimpanDraf(lanjutStepBerikutnya = false) {
    if (!acaraDrafAktif) return;
    setSedangSimpan(true);
    setPesan(null);

    try {
      const payload = bangunPayloadUpdate();

      if (Object.keys(payload).length > 0) {
        const supabase = createClient();
        const { data: updated, error } = await supabase
          .from('events')
          .update(payload)
          .eq('id', acaraDrafAktif.id)
          .select('*')
          .single();

        if (error) throw error;

        setDaftarAcara((prev) =>
          prev.map((item) =>
            item.id === acaraDrafAktif.id ? { ...item, ...updated } : item
          )
        );
      }

      if (lanjutStepBerikutnya && stepWizard < 3) {
        setStepWizard((s) => s + 1);
      } else {
        setPesan({
          jenis: 'sukses',
          teks: 'Perubahan draf acara berhasil disimpan.',
        });
      }
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal menyimpan draf acara.',
      });
    } finally {
      setSedangSimpan(false);
    }
  }

  async function handleTerbitkanAcara() {
    if (!acaraDrafAktif) return;
    setSedangSimpan(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const payload = bangunPayloadUpdate();

      if (Object.keys(payload).length > 0) {
        await supabase
          .from('events')
          .update(payload)
          .eq('id', acaraDrafAktif.id);
      }

      const { error: errPublish } = await supabase.rpc('publish_event', {
        p_event_id: acaraDrafAktif.id,
      });

      if (errPublish) throw errPublish;

      router.push(`/ketua/acara/${acaraDrafAktif.slug || acaraDrafAktif.id}`);
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks:
          err.message ||
          'Gagal menerbitkan acara. Pastikan denah & periode sudah lengkap.',
      });
    } finally {
      setSedangSimpan(false);
    }
  }

  const inisialProfil = (profil?.full_name || 'KT')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('');

  return (
    <div className="min-h-screen flex bg-[#131312] text-[#F3EFEA]">
      {/* SIDEBAR KIRI INTERAKTIF */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col justify-between bg-[#161513] border-r border-[#24221F] p-5">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-1">
            <div className="w-6 h-6 rounded border border-[#E5D5BC] grid grid-cols-2 gap-0.5 p-1">
              <span className="bg-[#E5D5BC] rounded-[1px]" />
              <span className="border border-[#E5D5BC] rounded-[1px]" />
              <span className="border border-[#E5D5BC] rounded-[1px]" />
              <span className="bg-[#E5D5BC] rounded-[1px]" />
            </div>
            <span className="text-sm font-extrabold tracking-[0.12em] text-[#F5F2EC]">
              CAMPUSBOOTH
            </span>
          </div>

          {/* Dropdown Pilih Acara */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setDropdownBuka((prev) => !prev)}
              className="w-full rounded-xl bg-[#1C1B19] hover:bg-[#23211E] border border-[#2B2925] p-3.5 flex items-center justify-between text-left transition"
            >
              <div>
                <p className="text-xs font-bold text-[#F5F2EC]">Pilih acara</p>
                <p className="text-[11px] text-[#8C857B] mt-0.5">
                  Kamu: Ketua Acara
                </p>
              </div>
              <svg
                className={`w-4 h-4 text-[#8C857B] transition-transform ${
                  dropdownBuka ? 'rotate-180' : ''
                }`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            {dropdownBuka && daftarAcara.length > 0 && (
              <div className="mt-2 rounded-xl bg-[#1C1B19] border border-[#2E2C28] py-1.5 shadow-xl space-y-0.5">
                {daftarAcara.map((ev) => (
                  <Link
                    key={ev.id}
                    href={`/ketua/acara/${ev.slug || ev.id}`}
                    className="flex items-center justify-between px-3.5 py-2 text-xs text-[#D6D0C7] hover:bg-[#262420] hover:text-[#F5F2EC] transition"
                  >
                    <span className="truncate pr-2 font-medium">{ev.name}</span>
                    <span className="text-[10px] text-[#8C857B] shrink-0">
                      {ev.status === 'published'
                        ? 'Terbit'
                        : ev.status === 'finished'
                        ? 'Selesai'
                        : ev.status === 'cancelled'
                        ? 'Batal'
                        : 'Draf'}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Petunjuk Kontekstual */}
          <div className="rounded-xl bg-[#181715]/60 border border-dashed border-[#2A2825] p-4 space-y-1.5">
            <p className="text-xs font-semibold text-[#B8B1A6]">
              Belum ada acara dipilih
            </p>
            <p className="text-[11px] text-[#7D766D] leading-relaxed">
              Pilih salah satu acara di daftar atau lewat dropdown di atas untuk
              membuka Dashboard, Denah, Pengajuan, dan Pembayaran.
            </p>
          </div>
        </div>

        {/* Profil Bawah */}
        <div className="flex items-center gap-3 pt-4 border-t border-[#24221F]">
          <div className="w-9 h-9 rounded-full bg-[#E5D5BC] text-[#171614] text-xs font-extrabold flex items-center justify-center shrink-0">
            {inisialProfil || 'KT'}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#F5F2EC] truncate">
              {profil?.full_name || 'Ketua Acara'}
            </p>
            <p className="text-[11px] text-[#7D766D] truncate">
              {profil?.email || ''}
            </p>
          </div>
        </div>
      </aside>

      {/* KONTEN UTAMA */}
      <main
        style={{
          background:
            'radial-gradient(25% 20% at 0% 105%, rgba(201, 169, 122, 0.05) 0%, rgba(201, 169, 122, 0.025) 40%, rgba(201, 169, 122, 0.006) 75%, rgba(201, 169, 122, 0) 100%), radial-gradient(30% 25% at 100% -5%, rgba(229, 213, 188, 0.07) 0%, rgba(229, 213, 188, 0.035) 40%, rgba(229, 213, 188, 0.0084) 75%, rgba(229, 213, 188, 0) 100%), #131312',
        }}
        className="flex-1 p-6 md:p-8"
      >
        <div className="max-w-[1220px] mx-auto space-y-6">
          {/* Header */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
              <span>KETUA ACARA</span>
              <span className="w-7 h-[1px] bg-[#463F35]" />
            </div>
            <h1 className="text-3xl md:text-[34px] font-extrabold tracking-tight text-[#F7F4EF]">
              Acara saya
            </h1>
            <p className="text-xs text-[#8C857B]">
              Acara yang ditugaskan Superadmin kepadamu sebagai Ketua.
            </p>
          </div>

          {/* Grid 2 Kolom */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* DAFTAR KARTU ACARA */}
            <div
              className={`${
                acaraDrafAktif ? 'lg:col-span-6' : 'lg:col-span-8'
              } space-y-4`}
            >
              {daftarAcara.length === 0 ? (
                <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-8 text-center text-xs text-[#8C857B]">
                  Belum ada acara yang ditugaskan kepadamu.
                </div>
              ) : (
                daftarAcara.map((ev) => {
                  const isDraft = ev.status === 'draft';
                  const isSelectedDraft =
                    isDraft && acaraDrafAktif?.id === ev.id;
                  const eventSlug = ev.slug || ev.id;

                  const badgeStatus =
                    ev.status === 'published'
                      ? {
                          label: 'Terbit',
                          dot: 'bg-[#7ED9A4]',
                          pill: 'bg-[#17281F] border-[#244433] text-[#8EE3B1]',
                        }
                      : ev.status === 'finished'
                      ? {
                          label: 'Selesai',
                          dot: 'bg-[#9D968C]',
                          pill: 'bg-[#22201D] border-[#33302B] text-[#B8B1A6]',
                        }
                      : ev.status === 'cancelled'
                      ? {
                          label: 'Dibatalkan',
                          dot: 'bg-[#E06C6C]',
                          pill: 'bg-[#2A1717] border-[#4A2525] text-[#F5B7B7]',
                        }
                      : {
                          label: 'Draf',
                          dot: 'bg-[#E5D5BC]',
                          pill: 'bg-[#29231B] border-[#453B2E] text-[#E5D5BC]',
                        };

                  const subKeterangan =
                    ev.status === 'published'
                      ? `Terbit, ${ev.terpakaiBooth} booth terpakai dari ${ev.totalBooth}`
                      : ev.status === 'finished'
                      ? `Selesai, ${ev.totalFeedback} feedback masuk`
                      : ev.totalBooth === 0
                      ? 'Denah belum diunggah'
                      : `Draf, ${ev.totalBooth} booth disiapkan`;

                  const kontenKartu = (
                    <div
                      className={`rounded-2xl p-5 border transition space-y-2.5 ${
                        isSelectedDraft
                          ? 'bg-[#1D1B18] border-[#524637]'
                          : 'bg-[#181715] border-[#2A2825] hover:border-[#3D3934]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="text-base font-bold text-[#F5F2EC]">
                          {ev.name}
                        </h2>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium shrink-0 ${badgeStatus.pill}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${badgeStatus.dot}`}
                          />
                          {badgeStatus.label}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-[#9D968C]">
                        <svg
                          className="w-3.5 h-3.5 text-[#7D766D] shrink-0"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <rect
                            x="3"
                            y="4"
                            width="18"
                            height="18"
                            rx="2"
                            ry="2"
                          />
                          <line x1="16" y1="2" x2="16" y2="6" />
                          <line x1="8" y1="2" x2="8" y2="6" />
                          <line x1="3" y1="10" x2="21" y2="10" />
                        </svg>
                        <span>
                          {isDraft && !ev.start_date
                            ? 'Draf · tanggal belum diisi'
                            : `${formatRentangTanggal(
                                ev.start_date,
                                ev.end_date
                              )}${ev.location ? ` · ${ev.location}` : ''}`}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <p className="text-[11px] text-[#7D766D]">
                          {subKeterangan}
                        </p>

                        {isDraft && (
                          <Link
                            href={`/ketua/acara/${eventSlug}`}
                            onClick={(e) => e.stopPropagation()}
                            className="text-[11px] font-semibold text-[#C9A97A] hover:underline shrink-0"
                          >
                            Masuk ke ruang kerja acara →
                          </Link>
                        )}
                      </div>
                    </div>
                  );

                  if (isDraft) {
                    return (
                      <div
                        key={ev.id}
                        onClick={() => pilihAcaraDraf(ev)}
                        className="cursor-pointer"
                      >
                        {kontenKartu}
                      </div>
                    );
                  }

                  return (
                    <Link
                      key={ev.id}
                      href={`/ketua/acara/${eventSlug}`}
                      className="block"
                    >
                      {kontenKartu}
                    </Link>
                  );
                })
              )}
            </div>

            {/* PANEL KANAN: WIZARD LENGKAPI ACARA BARU */}
            {acaraDrafAktif && (
              <div className="lg:col-span-6 bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-5">
                <div className="space-y-3">
                  <h2 className="text-lg font-extrabold text-[#F5F2EC]">
                    Lengkapi acara baru
                  </h2>

                  {/* Stepper 3 Langkah */}
                  <div className="flex items-center gap-2 text-[11px]">
                    {[
                      { num: 1, label: 'Info dasar' },
                      { num: 2, label: 'Periode & bayar' },
                      { num: 3, label: 'Kontak & ketentuan' },
                    ].map((s, idx) => {
                      const aktif = stepWizard === s.num;
                      return (
                        <div
                          key={s.num}
                          className="flex items-center gap-2 flex-1 last:flex-none"
                        >
                          <button
                            type="button"
                            onClick={() => setStepWizard(s.num)}
                            className="flex items-center gap-2 text-left"
                          >
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                aktif
                                  ? 'bg-[#E5D5BC] text-[#171614]'
                                  : 'bg-[#262421] text-[#8C857B]'
                              }`}
                            >
                              {s.num}
                            </span>
                            <span
                              className={
                                aktif
                                  ? 'font-bold text-[#F5F2EC]'
                                  : 'text-[#7D766D]'
                              }
                            >
                              {s.label}
                            </span>
                          </button>
                          {idx < 2 && (
                            <span className="h-[1px] flex-1 bg-[#2B2925]" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {pesan && (
                  <div
                    className={`p-3 rounded-xl text-xs border ${
                      pesan.jenis === 'error'
                        ? 'bg-[#2A1717] border-[#612828] text-[#F5B7B7]'
                        : 'bg-[#16261E] border-[#264D39] text-[#A8E6C3]'
                    }`}
                  >
                    {pesan.teks}
                  </div>
                )}

                {/* STEP 1: INFO DASAR */}
                {stepWizard === 1 && (
                  <div className="space-y-4 text-xs">
                    <div className="space-y-1.5">
                      <label className="font-semibold text-[#D6D0C7]">
                        Nama acara
                      </label>
                      <input
                        type="text"
                        value={form.name}
                        onChange={(e) =>
                          setForm({ ...form, name: e.target.value })
                        }
                        placeholder="Masukkan nama acara"
                        className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] placeholder-[#6E6860] focus:outline-none focus:border-[#E5D5BC]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-semibold text-[#D6D0C7]">
                        Lokasi
                      </label>
                      <input
                        type="text"
                        value={form.location}
                        onChange={(e) =>
                          setForm({ ...form, location: e.target.value })
                        }
                        placeholder="Masukkan lokasi acara"
                        className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] placeholder-[#6E6860] focus:outline-none focus:border-[#E5D5BC]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="font-semibold text-[#D6D0C7]">
                          Tanggal mulai
                        </label>
                        <input
                          type="date"
                          value={form.start_date}
                          onChange={(e) =>
                            setForm({ ...form, start_date: e.target.value })
                          }
                          className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="font-semibold text-[#D6D0C7]">
                          Tanggal selesai
                        </label>
                        <input
                          type="date"
                          value={form.end_date}
                          onChange={(e) =>
                            setForm({ ...form, end_date: e.target.value })
                          }
                          className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-semibold text-[#D6D0C7]">
                        Deskripsi untuk calon tenant
                      </label>
                      <textarea
                        rows={3}
                        value={form.description}
                        onChange={(e) =>
                          setForm({ ...form, description: e.target.value })
                        }
                        placeholder="Masukkan deskripsi singkat acara untuk calon tenant"
                        className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] placeholder-[#6E6860] focus:outline-none focus:border-[#E5D5BC]"
                      />
                    </div>
                  </div>
                )}

                {/* STEP 2: PERIODE & BAYAR */}
                {stepWizard === 2 && (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="font-semibold text-[#D6D0C7]">
                          Pendaftaran dibuka
                        </label>
                        <input
                          type="date"
                          value={form.registration_start}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              registration_start: e.target.value,
                            })
                          }
                          className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="font-semibold text-[#D6D0C7]">
                          Pendaftaran ditutup
                        </label>
                        <input
                          type="date"
                          value={form.registration_end}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              registration_end: e.target.value,
                            })
                          }
                          className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-semibold text-[#D6D0C7]">
                        Nama bank penerima
                      </label>
                      <input
                        type="text"
                        value={form.payment_bank}
                        onChange={(e) =>
                          setForm({ ...form, payment_bank: e.target.value })
                        }
                        placeholder="Masukkan nama bank penerima"
                        className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] placeholder-[#6E6860]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="font-semibold text-[#D6D0C7]">
                          Nomor rekening
                        </label>
                        <input
                          type="text"
                          value={form.payment_account_no}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              payment_account_no: e.target.value,
                            })
                          }
                          placeholder="Masukkan nomor rekening"
                          className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] placeholder-[#6E6860]"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="font-semibold text-[#D6D0C7]">
                          Atas nama rekening
                        </label>
                        <input
                          type="text"
                          value={form.payment_account_name}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              payment_account_name: e.target.value,
                            })
                          }
                          placeholder="Masukkan nama pemilik rekening"
                          className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] placeholder-[#6E6860]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP 3: KONTAK & KETENTUAN */}
                {stepWizard === 3 && (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="font-semibold text-[#D6D0C7]">
                          Nama narahubung
                        </label>
                        <input
                          type="text"
                          value={form.contact_name}
                          onChange={(e) =>
                            setForm({ ...form, contact_name: e.target.value })
                          }
                          placeholder="Masukkan nama narahubung"
                          className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] placeholder-[#6E6860]"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="font-semibold text-[#D6D0C7]">
                          Nomor WhatsApp
                        </label>
                        <input
                          type="text"
                          value={form.contact_phone}
                          onChange={(e) =>
                            setForm({ ...form, contact_phone: e.target.value })
                          }
                          placeholder="Masukkan nomor WhatsApp aktif"
                          className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] placeholder-[#6E6860]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-semibold text-[#D6D0C7]">
                        Syarat &amp; ketentuan tenant
                      </label>
                      <textarea
                        rows={4}
                        value={form.terms_conditions}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            terms_conditions: e.target.value,
                          })
                        }
                        placeholder="Masukkan syarat dan ketentuan untuk tenant"
                        className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] placeholder-[#6E6860]"
                      />
                    </div>
                  </div>
                )}

                {/* Keterangan & Tombol Bawah */}
                <div className="space-y-3 pt-1">
                  <p className="text-[11px] text-[#7D766D] leading-relaxed">
                    Acara tersimpan sebagai Draf. Denah dan pengajuan dibuka
                    setelah kamu menerbitkannya.
                  </p>

                  <div className="flex flex-wrap items-center gap-3">
                    {stepWizard < 3 ? (
                      <button
                        type="button"
                        disabled={sedangSimpan}
                        onClick={() => handleSimpanDraf(true)}
                        className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
                      >
                        {sedangSimpan
                          ? 'Menyimpan...'
                          : stepWizard === 1
                          ? 'Lanjut ke periode & bayar'
                          : 'Lanjut ke kontak & ketentuan'}
                      </button>
                    ) : (
                      <>
                        <Link
                          href={`/ketua/acara/${
                            acaraDrafAktif.slug || acaraDrafAktif.id
                          }/denah`}
                          className="px-4 py-2.5 rounded-xl bg-[#252320] border border-[#34312D] text-xs font-semibold text-[#E8E3DA] hover:bg-[#2E2C28] transition"
                        >
                          Atur denah
                        </Link>
                        <button
                          type="button"
                          disabled={sedangSimpan}
                          onClick={handleTerbitkanAcara}
                          className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
                        >
                          {sedangSimpan ? 'Memproses...' : 'Terbitkan acara'}
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={sedangSimpan}
                      onClick={() => handleSimpanDraf(false)}
                      className="px-4 py-2.5 rounded-xl text-xs font-semibold text-[#D6D0C7] hover:text-[#F7F4EF] disabled:opacity-50 transition"
                    >
                      Simpan draf
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}