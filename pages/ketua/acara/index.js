import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';
import { Ikon, Logo } from '../../../components/ketua/Icon';
import PopupGalat from '../../../components/ketua/PopupGalat';
import { buatGalat } from '../../../components/ketua/pesanGalat';
import BingkaiDialog from '../../../components/ketua/BingkaiDialog';
import { formatRentangTanggal } from '../../../components/ketua/format';
import {
  akhirHMinSatu,
  cekJadwalAcara,
  dariInputWib,
} from '../../../components/ketua/waktuWib';

function badgeStatusAcara(status) {
  switch (status) {
    case 'published':
      return {
        teks: 'Terbit',
        dot: 'bg-[#7ED9A4]',
        wrap: 'bg-[#172B21] border-[#284B39] text-[#8EE0B0]',
      };
    case 'finished':
      return {
        teks: 'Selesai',
        dot: 'bg-[#9D968C]',
        wrap: 'bg-[#22201D] border-[#35322C] text-[#C4BDB2]',
      };
    case 'cancelled':
      return {
        teks: 'Dibatalkan',
        dot: 'bg-[#E07A8C]',
        wrap: 'bg-[#2D181D] border-[#542832] text-[#EB94A4]',
      };
    default:
      return {
        teks: 'Draf',
        dot: 'bg-[#E5B869]',
        wrap: 'bg-[#262218] border-[#423926] text-[#E8C587]',
      };
  }
}

function labelPeranAnggota(item) {
  if (item.role === 'ketua') {
    return {
      utama: 'Ketua Acara',
      izin: 'Akses penuh',
      wrap: 'bg-[#2A2318] border-[#4A3C26] text-[#E5D5BC]',
    };
  }

  const daftarIzin = [];
  if (item.can_verify_payment) daftarIzin.push('Verifikasi bayar');
  if (item.can_edit_map) daftarIzin.push('Atur denah');

  return {
    utama: 'Panitia',
    izin: daftarIzin.length > 0 ? daftarIzin.join(' · ') : 'Panitia acara',
    wrap: 'bg-[#182236] border-[#2A3B5E] text-[#9AB8F5]',
  };
}

function buatSlug(nama) {
  const dasar = (nama || 'acara-baru')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  const akhiran = Math.random().toString(36).substring(2, 6);
  return `${dasar}-${akhiran}`;
}

export async function getServerSideProps(context) {
  const auth = await requireUser(context);
  if (auth.redirect) return auth;

  const { supabase, claims } = auth;
  const userId = claims.sub;

  // 1. Ambil profil & daftar keanggotaan event_members secara terpisah agar aman dari kegagalan nested join
  const [
    { data: profil, error: errProfil },
    { data: anggotaAcara, error: errAnggota },
    { data: akun, error: errAkun },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, phone_wa, created_at')
      .eq('id', userId)
      .single(),
    supabase
      .from('event_members')
      .select('event_id, role, can_edit_map, can_verify_payment, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    supabase.auth.getUser(),
  ]);

  if (errProfil) {
    console.error('[ketua/acara] Gagal memuat profil:', errProfil);
  }
  if (errAnggota) {
    console.error('[ketua/acara] Gagal memuat event_members:', errAnggota);
  }

  if (errAkun) {
    console.error('[ketua/acara] Gagal memuat akun:', errAkun);
  }

  const eventIds = [
    ...new Set((anggotaAcara || []).map((m) => m.event_id).filter(Boolean)),
  ];

  // 2. Ambil detail acara berdasarkan daftar event_id
  let eventsMap = new Map();
  if (eventIds.length > 0) {
    const { data: daftarEvents, error: errEvents } = await supabase
      .from('events')
      .select(
        'id, name, slug, status, location, start_date, end_date, created_at'
      )
      .in('id', eventIds);

    if (errEvents) {
      console.error('[ketua/acara] Gagal memuat events:', errEvents);
    }

    (daftarEvents || []).forEach((ev) => {
      eventsMap.set(ev.id, ev);
    });
  }

  const daftarAcara = (anggotaAcara || [])
    .map((m) => {
      const ev = eventsMap.get(m.event_id);
      if (!ev) return null;
      return {
        memberId: `${m.event_id}-${m.role}`,
        role: m.role,
        can_edit_map: Boolean(m.can_edit_map),
        can_verify_payment: Boolean(m.can_verify_payment),
        acara: ev,
      };
    })
    .filter(Boolean);

  // Tentukan apakah akun ini punya wewenang Ketua untuk membuat acara baru
  // Sesuai private.can_chair() di SQL. Dibaca dari server Auth, bukan dari token, karena
  // isi token baru berubah saat diperbarui (bisa sampai 1 jam setelah ditunjuk/dicabut).
  const infoAkun = akun?.user?.app_metadata ?? claims?.app_metadata;
  const bisaBuatAcara = infoAkun?.can_chair === true;

  return {
    props: {
      profil: {
        id: profil?.id || userId,
        full_name: profil?.full_name || 'Pengguna',
        phone_wa: profil?.phone_wa || '',
        email: claims.email || '',
      },
      daftarAcaraAwal: daftarAcara,
      bisaBuatAcara,
    },
  };
}

export default function PortalSemuaAcaraPage({
  profil,
  daftarAcaraAwal = [],
  bisaBuatAcara = false,
}) {
  const router = useRouter();
  const [daftarAcara, setDaftarAcara] = useState(daftarAcaraAwal);
  const [filterPeran, setFilterPeran] = useState('semua');
  const [bukaModalBuat, setBukaModalBuat] = useState(false);
  const [langkahWizard, setLangkahWizard] = useState(1);
  const [sedangMenyimpan, setSedangMenyimpan] = useState(false);
  const [pesan, setPesan] = useState(null);

  const [form, setForm] = useState({
    name: '',
    venue_name: '',
    description: '',
    start_date: '',
    end_date: '',
    registration_opens_at: '',
    registration_closes_at: '',
    payment_bank: '',
    payment_account_no: '',
    payment_account_name: '',
    contact_name: profil?.full_name || '',
    contact_whatsapp: profil?.phone_wa || '',
    contact_email: profil?.email || '',
    service_hours: '08.00–17.00 WIB',
    payment_instructions: '',
  });

  function ubahField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const daftarTerfilter = useMemo(() => {
    if (filterPeran === 'ketua') {
      return daftarAcara.filter((item) => item.role === 'ketua');
    }
    if (filterPeran === 'panitia') {
      return daftarAcara.filter((item) => item.role !== 'ketua');
    }
    if (filterPeran === 'draf') {
      return daftarAcara.filter((item) => item.acara.status === 'draft');
    }
    return daftarAcara;
  }, [daftarAcara, filterPeran]);

  async function handleKeluar() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/masuk');
  }

  async function handleSimpanAcara(lanjutKeDenah) {
    if (!bisaBuatAcara) return;
    setPesan(null);
    if (!form.name.trim() || !form.start_date) {
      setPesan(
        buatGalat(
          'Draf belum bisa disimpan',
          'Nama acara dan tanggal mulai wajib diisi.'
        )
      );
      setLangkahWizard(1);
      return;
    }

    // Periode yang belum diisi memakai nilai awal: dibuka sekarang, ditutup H-1.
    const endDate = form.end_date || form.start_date;
    const regOpens =
      dariInputWib(form.registration_opens_at) || new Date().toISOString();
    const regCloses =
      dariInputWib(form.registration_closes_at) ||
      akhirHMinSatu(form.start_date);
    const alasanJadwal = cekJadwalAcara({
      mulai: form.start_date,
      selesai: endDate,
      buka: regOpens,
      tutup: regCloses,
    });
    if (alasanJadwal) {
      setPesan(buatGalat('Draf belum bisa disimpan', alasanJadwal));
      setLangkahWizard(endDate < form.start_date ? 1 : 2);
      return;
    }

    setSedangMenyimpan(true);
    try {
      const supabase = createClient();
      const slugBaru = buatSlug(form.name);

      const { data: acaraBaru, error: errAcara } = await supabase.rpc(
        'create_event',
        {
          p_slug: slugBaru,
          p_name: form.name.trim(),
          p_location: form.venue_name.trim() || 'Kampus',
          p_start_date: form.start_date,
          p_end_date: endDate,
          p_registration_opens_at: regOpens,
          p_registration_closes_at: regCloses,
          p_description: form.description.trim() || null,
          p_payment_bank: form.payment_bank.trim() || null,
          p_payment_account_no: form.payment_account_no.trim() || null,
          p_payment_account_name: form.payment_account_name.trim() || null,
          p_payment_instructions: form.payment_instructions.trim() || null,
          p_contact_name: form.contact_name.trim() || null,
          p_contact_whatsapp: form.contact_whatsapp.trim() || null,
          p_contact_email: form.contact_email.trim() || null,
          p_service_hours: form.service_hours.trim() || null,
        }
      );

      if (errAcara) throw errAcara;

      const targetSlug = acaraBaru.slug || acaraBaru.id;
      if (lanjutKeDenah) {
        router.push(`/ketua/acara/${targetSlug}/denah`);
        return;
      }

      setDaftarAcara((prev) => [
        {
          memberId: `${acaraBaru.id}-ketua`,
          role: 'ketua',
          can_edit_map: true,
          can_verify_payment: true,
          acara: acaraBaru,
        },
        ...prev,
      ]);
      setBukaModalBuat(false);
      setLangkahWizard(1);
    } catch (err) {
      setPesan(buatGalat('Draf acara gagal disimpan', err));
    } finally {
      setSedangMenyimpan(false);
    }
  }

  return (
    <div
      style={{
        background:
          'radial-gradient(30% 25% at 100% 0%, rgba(229, 213, 188, 0.07) 0%, rgba(229, 213, 188, 0) 100%), #131312',
      }}
      className="min-h-screen text-[#F3EFEA]"
    >
      {/* Top Navbar */}
      <header className="border-b border-[#24221F] bg-[#141312]/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-[#F7F4EF] font-extrabold tracking-wider text-xs"
            >
              <Logo size={22} />
              <span>CAMPUSBOOTH</span>
            </Link>
            <span className="hidden sm:inline text-[#3C3832]">/</span>
            <span className="hidden sm:inline text-xs text-[#9D968C]">
              Ruang Kerja Panitia
            </span>
          </div>

          <div className="min-w-0 flex items-center gap-2 sm:gap-3 text-xs">
            <Link
              href="/"
              aria-label="Beranda publik"
              title="Beranda publik"
              className="self-stretch shrink-0 inline-flex items-center gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#1B1A18] hover:bg-[#262522] border border-[#2C2A27] hover:border-[#3E3B36] text-[13px] font-medium text-[#EFE5D1] transition"
            >
              <Ikon nama="rumah" size={16} />
              <span className="hidden sm:inline">Beranda publik</span>
            </Link>
            <span className="min-w-0 truncate font-semibold text-[#E8E3DA] hidden sm:inline">
              {profil?.full_name}
            </span>
            <button
              type="button"
              onClick={handleKeluar}
              className="shrink-0 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1B1A18] hover:bg-[#262522] border border-[#2C2A27] hover:border-[#6B2A2A] text-[13px] font-medium text-[#EFE5D1] hover:text-[#F5B7B7] transition"
            >
              Keluar
            </button>
          </div>
        </div>
      </header>

      {/* Konten Utama */}
      <main className="max-w-6xl mx-auto px-6 py-10 space-y-8">
        {/* Header Portal */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
              <span>PORTAL PANITIA · {profil?.full_name}</span>
              <span className="w-7 h-[1px] bg-[#463F35]" />
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
              {bisaBuatAcara ? 'Semua acara & draf baru' : 'Daftar acara terdaftar'}
            </h1>
            <p className="text-xs text-[#8C857B]">
              {bisaBuatAcara
                ? 'Pilih acara untuk membuka ruang kerja sesuai peranmu, atau buat draf acara baru sebagai Ketua.'
                : 'Pilih acara tempat kamu terdaftar sebagai panitia untuk membuka ruang kerjamu.'}
            </p>
          </div>

          {/* Tombol Buat Acara Baru hanya muncul untuk Ketua */}
          {bisaBuatAcara && (
            <button
              type="button"
              onClick={() => {
                setPesan(null);
                setLangkahWizard(1);
                setBukaModalBuat(true);
              }}
              className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 transition shrink-0"
            >
              + Buat acara baru
            </button>
          )}
        </div>

        {/* Filter Peran & Status (hanya ditampilkan jika punya lebih dari 1 acara atau adalah Ketua) */}
        {(daftarAcara.length > 0 || bisaBuatAcara) && (
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'semua', label: `Semua (${daftarAcara.length})` },
              ...(bisaBuatAcara
                ? [
                    {
                      id: 'ketua',
                      label: `Ketua (${
                        daftarAcara.filter((i) => i.role === 'ketua').length
                      })`,
                    },
                  ]
                : []),
              {
                id: 'panitia',
                label: `Panitia (${
                  daftarAcara.filter((i) => i.role !== 'ketua').length
                })`,
              },
              ...(bisaBuatAcara
                ? [
                    {
                      id: 'draf',
                      label: `Draf (${
                        daftarAcara.filter((i) => i.acara.status === 'draft')
                          .length
                      })`,
                    },
                  ]
                : []),
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterPeran(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition ${
                  filterPeran === tab.id
                    ? 'bg-[#E5D5BC] text-[#171614] border-[#E5D5BC]'
                    : 'bg-[#181715] text-[#9D968C] border-[#2A2825] hover:border-[#423E38]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {/* Grid Daftar Acara */}
        {daftarTerfilter.length === 0 ? (
          <div className="rounded-2xl bg-[#181715] border border-[#2A2825] p-12 text-center space-y-4">
            <p className="text-sm font-bold text-[#F5F2EC]">
              {bisaBuatAcara
                ? 'Belum ada acara pada kategori ini'
                : 'Kamu belum terdaftar di acara mana pun'}
            </p>
            <p className="text-xs text-[#8C857B] max-w-md mx-auto leading-relaxed">
              {bisaBuatAcara
                ? 'Belum ada acara yang sesuai filter ini. Mulai dengan membuat draf acara baru sebagai Ketua.'
                : 'Akses ruang kerja panitia hanya terbuka untuk acara tempat kamu diundang. Hubungi Ketua Acara untuk ditambahkan sebagai panitia, atau ajukan booth sebagai tenant di halaman beranda.'}
            </p>
            {bisaBuatAcara ? (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setPesan(null);
                    setLangkahWizard(1);
                    setBukaModalBuat(true);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 transition"
                >
                  + Buat acara baru
                </button>
              </div>
            ) : (
              <div>
                <Link
                  href="/"
                  className="inline-block px-5 py-2.5 rounded-xl bg-[#252320] border border-[#34312D] hover:bg-[#2F2D29] text-xs font-bold text-[#F5F2EC] transition"
                >
                  Lihat daftar acara publik
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {daftarTerfilter.map((item) => {
              const { acara } = item;
              const statusBadge = badgeStatusAcara(acara.status);
              const peranBadge = labelPeranAnggota(item);
              const targetSlug = acara.slug || acara.id;

              return (
                <div
                  key={item.memberId}
                  className="rounded-2xl bg-[#181715] border border-[#2A2825] hover:border-[#3F3B35] p-5 flex flex-col justify-between space-y-5 transition"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${statusBadge.wrap}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`}
                        />
                        {statusBadge.teks}
                      </span>

                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${peranBadge.wrap}`}
                      >
                        {peranBadge.utama}
                      </span>
                    </div>

                    <div>
                      <h2 className="text-lg font-extrabold text-[#F7F4EF] leading-snug">
                        {acara.name}
                      </h2>
                      <p className="text-xs text-[#8C857B] mt-1">
                        {formatRentangTanggal(
                          acara.start_date,
                          acara.end_date,
                          'Tanggal belum diatur'
                        )}
                        {acara.location ? ` · ${acara.location}` : ''}
                      </p>
                    </div>

                    <p className="text-[11px] text-[#9D968C]">
                      Izinmu:{' '}
                      <span className="text-[#D6D0C7]">{peranBadge.izin}</span>
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#24221F] flex items-center justify-between gap-3">
                    <Link
                      href={`/acara/${targetSlug}`}
                      className="text-xs text-[#8C857B] hover:text-[#E8E3DA] transition"
                    >
                      Halaman publik
                    </Link>

                    <Link
                      href={`/ketua/acara/${targetSlug}`}
                      className="px-4 py-2 rounded-xl bg-[#252320] border border-[#34312D] hover:bg-[#2F2D29] text-xs font-bold text-[#F5F2EC] transition"
                    >
                      Buka ruang kerja →
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Modal Wizard Buat Acara Baru (Hanya untuk Ketua) */}
      {bisaBuatAcara && bukaModalBuat && (
        <BingkaiDialog
          idJudul="judul-buat-acara"
          onTutup={() => setBukaModalBuat(false)}
          terkunci={sedangMenyimpan}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl rounded-2xl bg-[#181715] border border-[#2E2C28] p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#C9A97A]">
                  Langkah {langkahWizard} dari 3
                </p>
                <h2
                  id="judul-buat-acara"
                  className="text-lg font-extrabold text-[#F7F4EF]"
                >
                  Buat draf acara baru
                </h2>
              </div>
              <button
                type="button"
                disabled={sedangMenyimpan}
                onClick={() => setBukaModalBuat(false)}
                className="text-xs text-[#8C857B] hover:text-white px-2 py-1"
              >
                Tutup ✕
              </button>
            </div>

            {/* LANGKAH 1: INFO DASAR */}
            {langkahWizard === 1 && (
              <div className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label htmlFor="acara-nama-acara" className="font-semibold text-[#D6D0C7]">
                    Nama acara *
                  </label>
                  <input
                    id="acara-nama-acara"
                    type="text"
                    value={form.name}
                    onChange={(e) => ubahField('name', e.target.value)}
                    placeholder="Masukkan nama acara (mis. Bazar Kampus 2027)"
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="acara-lokasi-venue-acara" className="font-semibold text-[#D6D0C7]">
                    Lokasi / venue acara
                  </label>
                  <input
                    id="acara-lokasi-venue-acara"
                    type="text"
                    value={form.venue_name}
                    onChange={(e) => ubahField('venue_name', e.target.value)}
                    placeholder="Masukkan nama gedung atau lapangan"
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="acara-tanggal-mulai" className="font-semibold text-[#D6D0C7]">
                      Tanggal mulai *
                    </label>
                    <input
                      id="acara-tanggal-mulai"
                      type="date"
                      value={form.start_date}
                      onChange={(e) => ubahField('start_date', e.target.value)}
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="acara-tanggal-selesai" className="font-semibold text-[#D6D0C7]">
                      Tanggal selesai
                    </label>
                    <input
                      id="acara-tanggal-selesai"
                      type="date"
                      value={form.end_date}
                      onChange={(e) => ubahField('end_date', e.target.value)}
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="acara-deskripsi-singkat" className="font-semibold text-[#D6D0C7]">
                    Deskripsi singkat
                  </label>
                  <textarea
                    id="acara-deskripsi-singkat"
                    rows={3}
                    value={form.description}
                    onChange={(e) => ubahField('description', e.target.value)}
                    placeholder="Jelaskan konsep acara dan target pengunjung"
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                  />
                </div>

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
                    <label htmlFor="acara-pendaftaran-dibuka" className="font-semibold text-[#D6D0C7]">
                      Pendaftaran dibuka (WIB)
                    </label>
                    <input
                      id="acara-pendaftaran-dibuka"
                      type="datetime-local"
                      value={form.registration_opens_at}
                      onChange={(e) =>
                        ubahField('registration_opens_at', e.target.value)
                      }
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="acara-pendaftaran-ditutup" className="font-semibold text-[#D6D0C7]">
                      Pendaftaran ditutup (WIB)
                    </label>
                    <input
                      id="acara-pendaftaran-ditutup"
                      type="datetime-local"
                      value={form.registration_closes_at}
                      onChange={(e) =>
                        ubahField('registration_closes_at', e.target.value)
                      }
                      className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-[#9D968C]">
                  Kalau dikosongkan, pendaftaran dibuka sekarang dan ditutup H-1
                  pukul 23.59 WIB. Boleh diisi sampai hari terakhir acara kalau
                  booth kosong masih mau ditawarkan di hari H.
                </p>

                <div className="space-y-1.5">
                  <label htmlFor="acara-nama-bank-penerima" className="font-semibold text-[#D6D0C7]">
                    Nama bank penerima
                  </label>
                  <input
                    id="acara-nama-bank-penerima"
                    type="text"
                    value={form.payment_bank}
                    onChange={(e) => ubahField('payment_bank', e.target.value)}
                    placeholder="Masukkan nama bank penerima (mis. BCA / Mandiri)"
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="acara-nomor-rekening" className="font-semibold text-[#D6D0C7]">
                      Nomor rekening
                    </label>
                    <input
                      id="acara-nomor-rekening"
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
                    <label htmlFor="acara-atas-nama-rekening" className="font-semibold text-[#D6D0C7]">
                      Atas nama rekening
                    </label>
                    <input
                      id="acara-atas-nama-rekening"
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

                <p className="text-[11px] text-[#9D968C]">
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
                    <label htmlFor="acara-nama-narahubung" className="font-semibold text-[#D6D0C7]">
                      Nama narahubung
                    </label>
                    <input
                      id="acara-nama-narahubung"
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
                    <label htmlFor="acara-whatsapp-narahubung" className="font-semibold text-[#D6D0C7]">
                      WhatsApp narahubung
                    </label>
                    <input
                      id="acara-whatsapp-narahubung"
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
                    <label htmlFor="acara-email-narahubung" className="font-semibold text-[#D6D0C7]">
                      Email narahubung
                    </label>
                    <input
                      id="acara-email-narahubung"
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
                    <label htmlFor="acara-jam-layanan-panitia" className="font-semibold text-[#D6D0C7]">
                      Jam layanan panitia
                    </label>
                    <input
                      id="acara-jam-layanan-panitia"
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
                  <label htmlFor="acara-instruksi-pembayaran-ketentuan-tenant" className="font-semibold text-[#D6D0C7]">
                    Instruksi pembayaran &amp; ketentuan tenant
                  </label>
                  <textarea
                    id="acara-instruksi-pembayaran-ketentuan-tenant"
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
        </BingkaiDialog>
      )}

      <PopupGalat pesan={pesan} onTutup={() => setPesan(null)} />
    </div>
  );
}