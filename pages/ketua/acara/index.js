import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';
import { Logo } from '../../../components/Ketua/Icon';

function formatTanggalPendek(tanggalStr) {
  if (!tanggalStr) return '-';
  const d = new Date(tanggalStr);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatRentangTanggal(startStr, endStr) {
  if (!startStr) return 'Tanggal belum diatur';
  const s = new Date(startStr);
  const e = endStr ? new Date(endStr) : s;
  if (Number.isNaN(s.getTime())) return 'Tanggal belum diatur';

  const hariS = s.toLocaleDateString('id-ID', { day: 'numeric' });
  const bulanS = s.toLocaleDateString('id-ID', { month: 'short' });
  const tahunS = s.getFullYear();

  const hariE = e.toLocaleDateString('id-ID', { day: 'numeric' });
  const bulanE = e.toLocaleDateString('id-ID', { month: 'short' });
  const tahunE = e.getFullYear();

  if (startStr === endStr || !endStr) {
    return `${hariS} ${bulanS} ${tahunS}`;
  }
  if (bulanS === bulanE && tahunS === tahunE) {
    return `${hariS}–${hariE} ${bulanE} ${tahunE}`;
  }
  if (tahunS === tahunE) {
    return `${hariS} ${bulanS} – ${hariE} ${bulanE} ${tahunE}`;
  }
  return `${hariS} ${bulanS} ${tahunS} – ${hariE} ${bulanE} ${tahunE}`;
}

function toDateInputValue(val) {
  if (!val) return '';
  return String(val).slice(0, 10);
}

function toDatetimeLocalValue(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 16);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function buatSlugUnik(nama) {
  const dasar = (nama || 'acara')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  const akhiran = Math.random().toString(36).substring(2, 6);
  return `${dasar}-${akhiran}`;
}

function labelStatusAcara(status) {
  switch (status) {
    case 'published':
      return {
        teks: 'Terbit · pendaftaran buka',
        dot: 'bg-[#7ED9A4]',
        teksWarna: 'text-[#8EE0B0]',
      };
    case 'draft':
      return {
        teks: 'Draf · belum terbit',
        dot: 'bg-[#E5B869]',
        teksWarna: 'text-[#E8C587]',
      };
    case 'finished':
      return {
        teks: 'Selesai',
        dot: 'bg-[#9D968C]',
        teksWarna: 'text-[#B8B1A6]',
      };
    case 'cancelled':
      return {
        teks: 'Dibatalkan · refund berjalan',
        dot: 'bg-[#E07A8C]',
        teksWarna: 'text-[#EB94A4]',
      };
    default:
      return {
        teks: status || 'Draf',
        dot: 'bg-[#9D968C]',
        teksWarna: 'text-[#B8B1A6]',
      };
  }
}

const FORM_KOSONG = {
  name: '',
  location: '',
  start_date: '',
  end_date: '',
  description: '',
  registration_opens_at: '',
  registration_closes_at: '',
  payment_bank: '',
  payment_account_no: '',
  payment_account_name: '',
  payment_instructions: '',
  contact_name: '',
  contact_whatsapp: '',
  contact_email: '',
  service_hours: '',
};

export async function getServerSideProps(context) {
  const auth = await requireUser(context);
  if (auth.redirect) return auth;

  const { supabase, claims } = auth;
  const userId = claims.sub;

  const [{ data: profil }, { data: anggotaAcara }] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, email')
      .eq('id', userId)
      .single(),
    supabase
      .from('event_members')
      .select(
        `
        role,
        can_edit_map,
        can_verify_payment,
        events (*)
      `
      )
      .eq('user_id', userId),
  ]);

  const daftarAcaraRaw = (anggotaAcara || [])
    .filter((m) => m.events)
    .map((m) => ({
      role: m.role,
      can_edit_map: m.can_edit_map,
      can_verify_payment: m.can_verify_payment,
      ...m.events,
    }));

  const eventIds = daftarAcaraRaw.map((e) => e.id);

  let ringkasanPerEvent = {};
  if (eventIds.length > 0) {
    const [{ data: semuaBooth }, { data: semuaApp }] = await Promise.all([
      supabase.from('booths').select('id, event_id').in('event_id', eventIds),
      supabase
        .from('applications')
        .select('id, event_id, status')
        .in('event_id', eventIds),
    ]);

    eventIds.forEach((evId) => {
      const totalBooth = (semuaBooth || []).filter(
        (b) => b.event_id === evId
      ).length;
      const apps = (semuaApp || []).filter((a) => a.event_id === evId);
      const boothTerisi = apps.filter((a) =>
        ['awaiting_payment', 'payment_review', 'confirmed'].includes(a.status)
      ).length;
      const butuhAksi = apps.filter((a) =>
        ['submitted', 'payment_review', 'awaiting_refund'].includes(a.status)
      ).length;

      ringkasanPerEvent[evId] = {
        totalBooth,
        boothTerisi,
        butuhAksi,
      };
    });
  }

  const urutanStatus = {
    published: 1,
    draft: 2,
    cancelled: 3,
    finished: 4,
  };

  const daftarAcara = daftarAcaraRaw
    .map((ev) => ({
      ...ev,
      statistik: ringkasanPerEvent[ev.id] || {
        totalBooth: 0,
        boothTerisi: 0,
        butuhAksi: 0,
      },
    }))
    .sort((a, b) => {
      const sa = urutanStatus[a.status] || 9;
      const sb = urutanStatus[b.status] || 9;
      if (sa !== sb) return sa - sb;
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });

  return {
    props: {
      profil: profil || {
        id: userId,
        full_name: 'Ketua Acara',
        email: claims.email || '',
      },
      daftarAcaraAwal: daftarAcara,
    },
  };
}

export default function DaftarAcaraKetuaPage({
  profil,
  daftarAcaraAwal = [],
}) {
  const router = useRouter();
  const [daftarAcara, setDaftarAcara] = useState(daftarAcaraAwal);

  // modeWizard: 'baru' | 'edit' | null
  const [modeWizard, setModeWizard] = useState(null);
  const [acaraEdit, setAcaraEdit] = useState(null);
  const [langkahWizard, setLangkahWizard] = useState(1);
  const [form, setForm] = useState(FORM_KOSONG);
  const [sedangMenyimpan, setSedangMenyimpan] = useState(false);
  const [pesanWizard, setPesanWizard] = useState(null);

  const jumlahAktif = useMemo(
    () =>
      daftarAcara.filter((a) => ['published', 'draft'].includes(a.status))
        .length,
    [daftarAcara]
  );

  // Buka form kosong untuk membuat acara baru
  function bukaModalBuatBaru() {
    setModeWizard('baru');
    setAcaraEdit(null);
    setLangkahWizard(1);
    setPesanWizard(null);
    setForm(FORM_KOSONG);
  }

  // Buka form untuk mengedit acara draf yang sudah ada
  function bukaModalEditDraf(acara) {
    setModeWizard('edit');
    setAcaraEdit(acara);
    setLangkahWizard(1);
    setPesanWizard(null);
    setForm({
      name: acara.name || '',
      location: acara.location || '',
      start_date: toDateInputValue(acara.start_date),
      end_date: toDateInputValue(acara.end_date),
      description: acara.description || '',
      registration_opens_at: toDatetimeLocalValue(acara.registration_opens_at),
      registration_closes_at: toDatetimeLocalValue(acara.registration_closes_at),
      payment_bank: acara.payment_bank || '',
      payment_account_no: acara.payment_account_no || '',
      payment_account_name: acara.payment_account_name || '',
      payment_instructions: acara.payment_instructions || '',
      contact_name: acara.contact_name || '',
      contact_whatsapp: acara.contact_whatsapp || '',
      contact_email: acara.contact_email || '',
      service_hours: acara.service_hours || '',
    });
  }

  function tutupWizard() {
    setModeWizard(null);
    setAcaraEdit(null);
    setPesanWizard(null);
  }

  function ubahField(key, val) {
    setForm((prev) => ({ ...prev, [key]: val }));
  }

  async function handleSimpanAcara(lanjutKeDenah = false) {
    if (!form.name.trim() || !form.location.trim()) {
      setLangkahWizard(1);
      setPesanWizard('Nama acara dan lokasi wajib diisi.');
      return;
    }

    if (!form.start_date || !form.end_date) {
      setLangkahWizard(1);
      setPesanWizard('Tanggal mulai dan tanggal selesai acara wajib diisi.');
      return;
    }

    if (new Date(form.end_date) < new Date(form.start_date)) {
      setLangkahWizard(1);
      setPesanWizard(
        'Tanggal selesai acara tidak boleh lebih awal dari tanggal mulai.'
      );
      return;
    }

    if (!form.registration_opens_at || !form.registration_closes_at) {
      setLangkahWizard(2);
      setPesanWizard(
        'Tanggal pendaftaran dibuka dan ditutup wajib diisi.'
      );
      return;
    }

    if (
      new Date(form.registration_closes_at) <=
      new Date(form.registration_opens_at)
    ) {
      setLangkahWizard(2);
      setPesanWizard(
        'Waktu pendaftaran ditutup harus lebih akhir dari waktu dibuka.'
      );
      return;
    }

    setSedangMenyimpan(true);
    setPesanWizard(null);

    try {
      const supabase = createClient();

      const payloadDasar = {
        name: form.name.trim(),
        location: form.location.trim(),
        start_date: form.start_date,
        end_date: form.end_date,
        description: form.description.trim() || null,
        registration_opens_at: new Date(
          form.registration_opens_at
        ).toISOString(),
        registration_closes_at: new Date(
          form.registration_closes_at
        ).toISOString(),
        payment_bank: form.payment_bank.trim() || null,
        payment_account_no: form.payment_account_no.trim() || null,
        payment_account_name: form.payment_account_name.trim() || null,
        payment_instructions: form.payment_instructions.trim() || null,
        contact_name: form.contact_name.trim() || null,
        contact_whatsapp: form.contact_whatsapp.trim() || null,
        contact_email: form.contact_email.trim() || null,
        service_hours: form.service_hours.trim() || null,
      };

      if (modeWizard === 'baru') {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        const userId = user?.id || profil?.id;

        const { data: acaraBaru, error: errInsert } = await supabase
          .from('events')
          .insert({
            ...payloadDasar,
            slug: buatSlugUnik(form.name),
            status: 'draft',
            created_by: userId,
          })
          .select('*')
          .single();

        if (errInsert) throw errInsert;

        // Daftarkan pembuat acara sebagai Ketua Acara di event_members
        const { error: errMember } = await supabase
          .from('event_members')
          .insert({
            event_id: acaraBaru.id,
            user_id: userId,
            role: 'ketua',
            can_edit_map: true,
            can_verify_payment: true,
            added_by: userId,
          });

        if (errMember) throw errMember;

        const itemBaru = {
          ...acaraBaru,
          role: 'ketua',
          can_edit_map: true,
          can_verify_payment: true,
          statistik: {
            totalBooth: 0,
            boothTerisi: 0,
            butuhAksi: 0,
          },
        };

        setDaftarAcara((prev) => [itemBaru, ...prev]);

        if (lanjutKeDenah) {
          router.push(`/ketua/acara/${acaraBaru.slug || acaraBaru.id}/denah`);
        } else {
          tutupWizard();
        }
      } else if (modeWizard === 'edit' && acaraEdit) {
        const { data: updated, error: errUpdate } = await supabase
          .from('events')
          .update(payloadDasar)
          .eq('id', acaraEdit.id)
          .select('*')
          .single();

        if (errUpdate) throw errUpdate;

        setDaftarAcara((prev) =>
          prev.map((item) =>
            item.id === acaraEdit.id ? { ...item, ...updated } : item
          )
        );

        if (lanjutKeDenah) {
          const targetSlug = updated?.slug || acaraEdit.slug || acaraEdit.id;
          router.push(`/ketua/acara/${targetSlug}/denah`);
        } else {
          tutupWizard();
        }
      }
    } catch (err) {
      setPesanWizard(err.message || 'Gagal menyimpan data acara.');
    } finally {
      setSedangMenyimpan(false);
    }
  }

  async function handleKeluar() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/masuk');
  }

  return (
    <div
      style={{
        background:
          'radial-gradient(28% 24% at 0% 100%, rgba(201, 169, 122, 0.06) 0%, rgba(201, 169, 122, 0) 100%), radial-gradient(35% 30% at 100% 0%, rgba(229, 213, 188, 0.08) 0%, rgba(229, 213, 188, 0) 100%), #131312',
      }}
      className="min-h-screen text-[#F3EFEA] flex flex-col"
    >
      {/* Top Navbar */}
      <header className="w-full border-b border-[#24221F] px-6 md:px-10 h-16 flex items-center justify-between">
        <Link href="/ketua/acara" className="flex items-center gap-3">
          <Logo />
          <span className="text-xs font-bold tracking-[0.18em] text-[#E5D5BC]">
            CAMPUSBOOTH
          </span>
        </Link>

        <div className="flex items-center gap-4 text-xs">
          <span className="text-[#8C857B] hidden sm:inline">
            {profil?.email}
          </span>
          <button
            type="button"
            onClick={handleKeluar}
            className="px-3.5 py-2 rounded-xl bg-[#1C1B18] border border-[#2C2A26] text-[#D6D0C7] hover:text-white hover:border-[#46423B] transition"
          >
            Keluar
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1180px] mx-auto px-6 md:px-10 py-10 space-y-7">
        {/* Header + Tombol Buat Acara Baru */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
              <span>PORTAL PANITIA · {profil?.full_name}</span>
              <span className="w-7 h-[1px] bg-[#463F35]" />
            </div>
            <h1 className="text-3xl md:text-[34px] font-extrabold tracking-tight text-[#F7F4EF]">
              Acara saya
            </h1>
            <p className="text-xs text-[#8C857B]">
              {daftarAcara.length} acara terdaftar · {jumlahAktif} aktif
            </p>
          </div>

          <button
            type="button"
            onClick={bukaModalBuatBaru}
            className="px-4 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 transition"
          >
            + Buat acara baru
          </button>
        </div>

        {/* Grid Kartu Daftar Acara */}
        {daftarAcara.length === 0 ? (
          <div className="rounded-2xl bg-[#181715] border border-[#2A2825] p-12 text-center space-y-4">
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#F5F2EC]">
                Belum ada acara yang dibuat
              </p>
              <p className="text-xs text-[#8C857B]">
                Mulai buat acara baru untuk menyiapkan denah booth dan membuka
                pendaftaran tenant.
              </p>
            </div>
            <button
              type="button"
              onClick={bukaModalBuatBaru}
              className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 transition"
            >
              + Buat acara baru
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {daftarAcara.map((item) => {
              const badge = labelStatusAcara(item.status);
              const targetSlug = item.slug || item.id;
              const isKetuaAcara = item.role === 'ketua';

              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[#181715] border border-[#2A2825] hover:border-[#3E3A34] p-6 flex flex-col justify-between space-y-6 transition"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-2 text-[11px] font-semibold ${badge.teksWarna}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${badge.dot}`}
                        />
                        {badge.teks}
                      </span>

                      <span className="px-2.5 py-0.5 rounded-full bg-[#22201D] border border-[#322F2A] text-[10px] font-semibold text-[#B8B1A6]">
                        {isKetuaAcara ? 'Ketua Acara' : 'Panitia'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h2 className="text-lg font-extrabold text-[#F7F4EF] leading-snug">
                        {item.name}
                      </h2>
                      <p className="text-xs text-[#8C857B]">
                        {item.location || 'Lokasi belum diisi'} ·{' '}
                        {formatRentangTanggal(item.start_date, item.end_date)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#24221F] text-xs">
                      {item.status === 'draft' ? (
                        <>
                          <div>
                            <p className="text-[11px] text-[#7D766D]">Denah</p>
                            <p className="font-bold text-[#E8C587] mt-0.5">
                              {item.map_image_path
                                ? `${item.statistik.totalBooth} booth`
                                : 'Belum diunggah'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#7D766D]">
                              Dibuat
                            </p>
                            <p className="font-bold text-[#F5F2EC] mt-0.5">
                              {formatTanggalPendek(item.created_at)}
                            </p>
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <p className="text-[11px] text-[#7D766D]">
                              Booth terisi
                            </p>
                            <p className="font-bold text-[#F5F2EC] mt-0.5">
                              {item.statistik.boothTerisi} /{' '}
                              {item.statistik.totalBooth}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#7D766D]">
                              Butuh aksi
                            </p>
                            <p className="font-bold text-[#F5F2EC] mt-0.5">
                              {item.statistik.butuhAksi}
                            </p>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {item.status === 'draft' && isKetuaAcara && (
                        <button
                          type="button"
                          onClick={() => bukaModalEditDraf(item)}
                          className="flex-1 py-2.5 px-3 rounded-xl bg-[#25221C] border border-[#3B352A] text-xs font-semibold text-[#E5D5BC] hover:bg-[#2F2B23] transition"
                        >
                          Edit draf
                        </button>
                      )}

                      <Link
                        href={`/ketua/acara/${targetSlug}`}
                        className={`${
                          item.status === 'draft' && isKetuaAcara
                            ? 'flex-1'
                            : 'w-full'
                        } py-2.5 px-3 rounded-xl bg-[#1F1E1B] border border-[#2E2C28] hover:border-[#4A463F] text-center text-xs font-bold text-[#F5F2EC] transition`}
                      >
                        Buka ruang kerja →
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* =================================================================== */}
      {/* MODAL WIZARD: BUAT ACARA BARU / EDIT DRAF                           */}
      {/* =================================================================== */}
      {modeWizard && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-[#1B1A18] border border-[#302D28] p-6 md:p-7 space-y-5 shadow-2xl my-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-extrabold text-[#F7F4EF]">
                {modeWizard === 'baru' ? 'Buat acara baru' : 'Edit draf acara'}
              </h2>
              <button
                type="button"
                onClick={tutupWizard}
                className="text-xs text-[#8C857B] hover:text-[#F5F2EC]"
              >
                ✕ Tutup
              </button>
            </div>

            {/* Stepper 3 Tahap */}
            <div className="flex items-center justify-between gap-2 text-xs pb-1">
              {[
                { num: 1, label: 'Info dasar' },
                { num: 2, label: 'Periode & bayar' },
                { num: 3, label: 'Kontak & instruksi' },
              ].map((step, idx) => {
                const aktif = langkahWizard === step.num;
                const selesai = langkahWizard > step.num;
                return (
                  <div
                    key={step.num}
                    className="flex items-center gap-2 flex-1 last:flex-none"
                  >
                    <button
                      type="button"
                      onClick={() => setLangkahWizard(step.num)}
                      className="flex items-center gap-2 text-left"
                    >
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                          aktif
                            ? 'bg-[#E5D5BC] text-[#171614]'
                            : selesai
                            ? 'bg-[#7ED9A4] text-[#13241B]'
                            : 'bg-[#262420] text-[#8C857B]'
                        }`}
                      >
                        {step.num}
                      </span>
                      <span
                        className={`font-semibold whitespace-nowrap ${
                          aktif ? 'text-[#F5F2EC]' : 'text-[#7D766D]'
                        }`}
                      >
                        {step.label}
                      </span>
                    </button>
                    {idx < 2 && (
                      <div className="h-[1px] bg-[#2D2A25] flex-1 min-w-[16px]" />
                    )}
                  </div>
                );
              })}
            </div>

            {pesanWizard && (
              <div className="p-3 rounded-xl bg-[#2A1717] border border-[#612828] text-xs text-[#F5B7B7]">
                {pesanWizard}
              </div>
            )}

            {/* LANGKAH 1: INFO DASAR */}
            {langkahWizard === 1 && (
              <div className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label className="font-semibold text-[#D6D0C7]">
                    Nama acara *
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => ubahField('name', e.target.value)}
                    placeholder="Masukkan nama acara"
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-[#D6D0C7]">
                    Lokasi *
                  </label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => ubahField('location', e.target.value)}
                    placeholder="Masukkan lokasi pelaksanaan acara"
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="font-semibold text-[#D6D0C7]">
                      Tanggal mulai *
                    </label>
                    <input
                      type="date"
                      value={form.start_date}
                      onChange={(e) => ubahField('start_date', e.target.value)}
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-semibold text-[#D6D0C7]">
                      Tanggal selesai *
                    </label>
                    <input
                      type="date"
                      value={form.end_date}
                      onChange={(e) => ubahField('end_date', e.target.value)}
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-[#D6D0C7]">
                    Deskripsi singkat
                  </label>
                  <textarea
                    rows={3}
                    value={form.description}
                    onChange={(e) => ubahField('description', e.target.value)}
                    placeholder="Masukkan deskripsi singkat acara dan target pengunjung"
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                  />
                </div>

                <p className="text-[11px] text-[#7D766D]">
                  Acara tersimpan sebagai Draf. Denah dan pengajuan dibuka
                  setelah kamu menerbitkannya.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setLangkahWizard(2)}
                    className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] font-bold hover:opacity-90 transition"
                  >
                    Lanjut ke periode &amp; bayar
                  </button>
                  <button
                    type="button"
                    disabled={sedangMenyimpan}
                    onClick={() => handleSimpanAcara(false)}
                    className="px-4 py-2.5 text-[#D6D0C7] hover:text-white font-semibold"
                  >
                    {sedangMenyimpan ? 'Menyimpan...' : 'Simpan draf'}
                  </button>
                </div>
              </div>
            )}

            {/* LANGKAH 2: PERIODE & BAYAR */}
            {langkahWizard === 2 && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="font-semibold text-[#D6D0C7]">
                      Pendaftaran dibuka *
                    </label>
                    <input
                      type="datetime-local"
                      value={form.registration_opens_at}
                      onChange={(e) =>
                        ubahField('registration_opens_at', e.target.value)
                      }
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-semibold text-[#D6D0C7]">
                      Pendaftaran ditutup *
                    </label>
                    <input
                      type="datetime-local"
                      value={form.registration_closes_at}
                      onChange={(e) =>
                        ubahField('registration_closes_at', e.target.value)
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
                    onChange={(e) => ubahField('payment_bank', e.target.value)}
                    placeholder="Masukkan nama bank penerima (mis. BCA / Mandiri)"
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="font-semibold text-[#D6D0C7]">
                      Nomor rekening
                    </label>
                    <input
                      type="text"
                      value={form.payment_account_no}
                      onChange={(e) =>
                        ubahField('payment_account_no', e.target.value)
                      }
                      placeholder="Masukkan nomor rekening"
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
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
                        ubahField('payment_account_name', e.target.value)
                      }
                      placeholder="Masukkan nama pemilik rekening"
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-[#7D766D]">
                  Acara tersimpan sebagai Draf. Denah dan pengajuan dibuka
                  setelah kamu menerbitkannya.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setLangkahWizard(3)}
                    className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] font-bold hover:opacity-90 transition"
                  >
                    Lanjut ke kontak &amp; instruksi
                  </button>
                  <button
                    type="button"
                    disabled={sedangMenyimpan}
                    onClick={() => handleSimpanAcara(false)}
                    className="px-4 py-2.5 text-[#D6D0C7] hover:text-white font-semibold"
                  >
                    {sedangMenyimpan ? 'Menyimpan...' : 'Simpan draf'}
                  </button>
                </div>
              </div>
            )}

            {/* LANGKAH 3: KONTAK & INSTRUKSI */}
            {langkahWizard === 3 && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="font-semibold text-[#D6D0C7]">
                      Nama narahubung
                    </label>
                    <input
                      type="text"
                      value={form.contact_name}
                      onChange={(e) =>
                        ubahField('contact_name', e.target.value)
                      }
                      placeholder="Masukkan nama narahubung panitia"
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-semibold text-[#D6D0C7]">
                      WhatsApp narahubung
                    </label>
                    <input
                      type="text"
                      value={form.contact_whatsapp}
                      onChange={(e) =>
                        ubahField('contact_whatsapp', e.target.value)
                      }
                      placeholder="Masukkan nomor WhatsApp aktif"
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="font-semibold text-[#D6D0C7]">
                      Email narahubung
                    </label>
                    <input
                      type="email"
                      value={form.contact_email}
                      onChange={(e) =>
                        ubahField('contact_email', e.target.value)
                      }
                      placeholder="Masukkan alamat email panitia"
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-semibold text-[#D6D0C7]">
                      Jam layanan panitia
                    </label>
                    <input
                      type="text"
                      value={form.service_hours}
                      onChange={(e) =>
                        ubahField('service_hours', e.target.value)
                      }
                      placeholder="Masukkan jam layanan (mis. 08.00–17.00 WIB)"
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-[#D6D0C7]">
                    Instruksi pembayaran &amp; ketentuan tenant
                  </label>
                  <textarea
                    rows={3}
                    value={form.payment_instructions}
                    onChange={(e) =>
                      ubahField('payment_instructions', e.target.value)
                    }
                    placeholder="Masukkan instruksi transfer pembayaran atau ketentuan untuk tenant"
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={sedangMenyimpan}
                    onClick={() => handleSimpanAcara(true)}
                    className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] font-bold hover:opacity-90 disabled:opacity-50 transition"
                  >
                    {sedangMenyimpan
                      ? 'Menyimpan...'
                      : 'Simpan & lanjut ke denah →'}
                  </button>
                  <button
                    type="button"
                    disabled={sedangMenyimpan}
                    onClick={() => handleSimpanAcara(false)}
                    className="px-4 py-2.5 text-[#D6D0C7] hover:text-white font-semibold"
                  >
                    Simpan draf saja
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}