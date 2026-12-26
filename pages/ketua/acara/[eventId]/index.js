import { useMemo, useState } from 'react';
import Link from 'next/link';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import PopupGalat from '../../../../components/ketua/PopupGalat';
import { buatGalat } from '../../../../components/ketua/pesanGalat';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';

function formatRupiah(nominal) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(nominal) || 0);
}

function formatTanggalPendek(tanggalStr) {
  if (!tanggalStr) return '-';
  const d = new Date(tanggalStr);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  });
}

function formatTanggalLengkap(tanggalStr) {
  if (!tanggalStr) return '-';
  const d = new Date(tanggalStr);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
  });
}

function formatRentangTanggal(startStr, endStr) {
  if (!startStr) return '-';
  const s = new Date(startStr);
  const e = endStr ? new Date(endStr) : s;
  if (Number.isNaN(s.getTime())) return '-';

  const hari = (d) =>
    d.toLocaleDateString('id-ID', { day: 'numeric', timeZone: 'Asia/Jakarta' });
  const bulan = (d) =>
    d.toLocaleDateString('id-ID', {
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });
  const hariMulai = hari(s);
  const hariSelesai = hari(e);
  const bulanTahun = bulan(e);

  if (bulan(s) === bulanTahun) {
    if (hariMulai === hariSelesai) return `${hariMulai} ${bulanTahun}`;
    return `${hariMulai}–${hariSelesai} ${bulanTahun}`;
  }
  return `${formatTanggalPendek(startStr)} – ${formatTanggalLengkap(endStr)}`;
}

function formatTanggalJamWib(tanggalStr) {
  if (!tanggalStr) return '-';
  const d = new Date(tanggalStr);
  if (Number.isNaN(d.getTime())) return '-';
  const tgl = d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  });
  const jam = d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  });
  return `${tgl}, ${jam.replace(':', '.')}`;
}

function hitungHMinSatu(startStr) {
  if (!startStr) return null;
  const d = new Date(startStr);
  if (Number.isNaN(d.getTime())) return null;
  d.setDate(d.getDate() - 1);
  return d.toISOString();
}

function deskripsiIzinPanitia(canVerifyPayment, canEditMap) {
  if (canVerifyPayment && canEditMap) {
    return 'Kamu panitia dengan izin verifikasi pembayaran & atur denah';
  }
  if (canVerifyPayment) {
    return 'Kamu panitia dengan izin verifikasi pembayaran';
  }
  if (canEditMap) {
    return 'Kamu panitia dengan izin atur denah';
  }
  return 'Kamu terdaftar sebagai panitia di acara ini';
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
      .select(
        'role, can_edit_map, can_verify_payment, events(id, slug, name, status, start_date, end_date)'
      )
      .eq('user_id', userId),
  ]);

  if (errProfil) {
    console.error('[ketua/index] Gagal memuat profil:', errProfil);
  }
  if (errAcaraSaya) {
    console.error('[ketua/index] Gagal memuat acaraSaya:', errAcaraSaya);
  }

  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      eventId
    );

  const queryAcara = supabase.from('events').select('*');
  const { data: acara, error: errAcara } = isUuid
    ? await queryAcara.eq('id', eventId).single()
    : await queryAcara.eq('slug', eventId).single();

  if (errAcara || !acara) {
    if (errAcara) {
      console.error('[ketua/index] Gagal memuat acara:', errAcara);
    }
    return { notFound: true };
  }

  const member =
    (acaraSaya || []).find((m) => m.events?.id === acara.id) || null;

  if (!member) {
    return {
      redirect: {
        destination: '/ketua/acara',
        permanent: false,
      },
    };
  }

  // Ambil nama Ketua Acara untuk ditampilkan di banner info Panitia
  let ketuaNama = acara.contact_name || 'Ketua Acara';
  const { data: ketuaMember, error: errKetuaMember } = await supabase
    .from('event_members')
    .select('user_id')
    .eq('event_id', acara.id)
    .eq('role', 'ketua')
    .limit(1)
    .maybeSingle();

  if (errKetuaMember) {
    console.error('[ketua/index] Gagal memuat ketuaMember:', errKetuaMember);
  }

  if (ketuaMember?.user_id) {
    const { data: ketuaProfil, error: errKetuaProfil } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', ketuaMember.user_id)
      .maybeSingle();

    if (errKetuaProfil) {
      console.error('[ketua/index] Gagal memuat profil ketua:', errKetuaProfil);
    }

    if (ketuaProfil?.full_name) {
      ketuaNama = ketuaProfil.full_name;
    }
  }

  // Ambil data booths, applications, dan view public_booth_status (fallback jika RLS membatasi Panitia Denah)
  const [
    { data: daftarBooth, error: errBooth },
    { data: daftarPengajuan, error: errPengajuan },
    { data: statusBoothPublik, error: errStatusPublik },
  ] = await Promise.all([
    supabase
      .from('booths')
      .select('*')
      .eq('event_id', acara.id)
      .order('code', { ascending: true }),
    supabase
      .from('applications')
      .select(
        `
        id,
        event_id,
        booth_id,
        tenant_id,
        business_name,
        status,
        payment_deadline,
        closes_booth,
        amount,
        price_snapshot,
        created_at,
        booths (
          id,
          code,
          price
        )
      `
      )
      .eq('event_id', acara.id)
      .order('created_at', { ascending: true }),
    supabase
      .from('public_booth_status')
      .select('*')
      .eq('event_id', acara.id),
  ]);

  if (errBooth) {
    console.error('[ketua/index] Gagal memuat booths:', errBooth);
  }
  if (errPengajuan) {
    console.error('[ketua/index] Gagal memuat applications:', errPengajuan);
  }
  if (errStatusPublik) {
    console.error('[ketua/index] Gagal memuat public_booth_status:', errStatusPublik);
  }

  const confirmedAppIds = (daftarPengajuan || [])
    .filter((a) => a.status === 'confirmed')
    .map((a) => a.id);

  // Ambil booth_designs untuk mendeteksi papan nama yang perlu dicek moderasi
  const { data: daftarDesain, error: errDesain } =
    confirmedAppIds.length > 0
      ? await supabase
          .from('booth_designs')
          .select('application_id, sign_text, reset_at')
          .in('application_id', confirmedAppIds)
      : { data: [], error: null };

  if (errDesain) {
    console.error('[ketua/index] Gagal memuat booth_designs:', errDesain);
  }

  return {
    props: {
      acara,
      acaraSaya: acaraSaya || [],
      member,
      ketuaNama,
      profil: {
        ...(profil || { id: userId, full_name: 'Pengguna' }),
        email: claims.email || '',
      },
      boothsAwal: daftarBooth || [],
      applicationsAwal: daftarPengajuan || [],
      designsAwal: daftarDesain || [],
      publicBoothStatusAwal: statusBoothPublik || [],
    },
  };
}

export default function DashboardKetuaPage({
  acara,
  acaraSaya,
  member,
  ketuaNama,
  profil,
  boothsAwal = [],
  applicationsAwal = [],
  designsAwal = [],
  publicBoothStatusAwal = [],
}) {
  const [applications, setApplications] = useState(applicationsAwal);
  const [sedangBatalkanId, setSedangBatalkanId] = useState(null);
  const [pesan, setPesan] = useState(null);

  const eventSlug = acara.slug || acara.id;
  const isKetua = !member || member.role === 'ketua';
  const canEditMap = isKetua || Boolean(member?.can_edit_map);
  const canVerifyPayment = isKetua || Boolean(member?.can_verify_payment);

  const fallbackNama = isKetua ? 'Ketua' : 'Panitia';
  const namaDepan = (profil?.full_name || fallbackNama).trim().split(/\s+/)[0];

  // Hitung seluruh metrik & item "Perlu tindakan" secara dinamis
  const analisis = useMemo(() => {
    const sekarang = new Date();
    const totalBooth = boothsAwal.length;

    const appByBooth = new Map();
    applications.forEach((app) => {
      if (!appByBooth.has(app.booth_id)) appByBooth.set(app.booth_id, []);
      appByBooth.get(app.booth_id).push(app);
    });

    const publicStatusMap = new Map();
    publicBoothStatusAwal.forEach((item) => {
      const key = item.booth_id || item.id;
      if (key) publicStatusMap.set(key, item);
      if (item.code) publicStatusMap.set(item.code, item);
    });

    const boothDenganStatus = boothsAwal.map((b) => {
      const apps = appByBooth.get(b.id) || [];
      const pub = publicStatusMap.get(b.id) || publicStatusMap.get(b.code);

      const adaConfirmed =
        apps.some((a) => a.status === 'confirmed') ||
        (apps.length === 0 && pub?.status === 'filled');
      const adaPendingPay =
        apps.some((a) =>
          ['awaiting_payment', 'payment_review'].includes(a.status)
        ) ||
        (apps.length === 0 && pub?.status === 'booked');
      const ditutup =
        b.is_closed ||
        apps.some((a) => a.closes_booth === true) ||
        (apps.length === 0 && pub?.status === 'closed');

      let statusDenah = 'tersedia';
      if (adaConfirmed) {
        statusDenah = 'terisi';
      } else if (adaPendingPay) {
        statusDenah = 'dipesan';
      } else if (ditutup) {
        statusDenah = 'ditutup';
      }

      return {
        ...b,
        statusDenah,
      };
    });

    const tersediaCount = boothDenganStatus.filter(
      (b) => b.statusDenah === 'tersedia'
    ).length;
    const dipesanCount = boothDenganStatus.filter(
      (b) => b.statusDenah === 'dipesan'
    ).length;
    const terisiCount = boothDenganStatus.filter(
      (b) => b.statusDenah === 'terisi'
    ).length;

    // Pengajuan menunggu review (submitted)
    const submittedApps = applications.filter((a) => a.status === 'submitted');
    const submittedPerBooth = new Map();
    submittedApps.forEach((a) => {
      submittedPerBooth.set(
        a.booth_id,
        (submittedPerBooth.get(a.booth_id) || 0) + 1
      );
    });

    let boothBerebutKode = null;
    let boothBerebutJumlah = 0;
    submittedPerBooth.forEach((count, boothId) => {
      if (count > 1 && count > boothBerebutJumlah) {
        boothBerebutJumlah = count;
        const found = boothsAwal.find((b) => b.id === boothId);
        boothBerebutKode = found?.code || null;
      }
    });

    // Menunggu pembayaran (awaiting_payment & payment_review)
    const awaitingPayApps = applications.filter(
      (a) => a.status === 'awaiting_payment'
    );
    const paymentReviewApps = applications.filter(
      (a) => a.status === 'payment_review'
    );
    const totalMenungguBayar =
      awaitingPayApps.length + paymentReviewApps.length;

    const tagihanLewatTenggat = awaitingPayApps.filter((a) => {
      if (!a.payment_deadline) return false;
      return new Date(a.payment_deadline) < sekarang;
    });

    // Terkonfirmasi & total pemasukan
    const confirmedApps = applications.filter((a) => a.status === 'confirmed');
    const totalPemasukan = confirmedApps.reduce(
      (acc, a) =>
        acc + Number(a.amount ?? a.price_snapshot ?? a.booths?.price ?? 0),
      0
    );

    // Deteksi desain booth dengan karakter/panjang berlebihan untuk moderasi
    const desainPerluCek = designsAwal.filter((d) => {
      if (!d.sign_text || d.reset_at) return false;
      const teks = d.sign_text.trim();
      const banyakKapital =
        teks.length >= 6 && teks === teks.toUpperCase() && /[A-Z]/.test(teks);
      const adaSimbolNonStandar = /[^\w\s&.,'-]/.test(teks);
      return banyakKapital || adaSimbolNonStandar;
    });

    const desainPertama = desainPerluCek[0]
      ? applications.find((a) => a.id === desainPerluCek[0].application_id)
      : null;

    return {
      totalBooth,
      tersediaCount,
      dipesanCount,
      terisiCount,
      boothDenganStatus,
      submittedCount: submittedApps.length,
      boothBerebutKode,
      boothBerebutJumlah,
      totalMenungguBayar,
      paymentReviewCount: paymentReviewApps.length,
      tagihanLewatTenggat,
      confirmedCount: confirmedApps.length,
      totalPemasukan,
      desainPerluCekCount: desainPerluCek.length,
      desainPertamaKode: desainPertama?.booths?.code || null,
    };
  }, [boothsAwal, applications, designsAwal, publicBoothStatusAwal]);

  // Status badge di bawah judul Halo, [Nama]
  const infoStatusHeader = useMemo(() => {
    const s = String(acara.status || '').toLowerCase();
    const now = new Date();
    const regClose = acara.registration_closes_at
      ? new Date(acara.registration_closes_at)
      : null;

    if (s === 'published') {
      const masihBuka = !regClose || regClose >= now;
      return {
        dotColor: 'bg-[#7ED9A4]',
        textColor: 'text-[#8EE3B1]',
        label: masihBuka
          ? 'Terbit · pengajuan dibuka'
          : 'Terbit · pengajuan ditutup',
      };
    }
    if (s === 'finished') {
      return {
        dotColor: 'bg-[#E5D5BC]',
        textColor: 'text-[#E5D5BC]',
        label: 'Selesai · evaluasi dibuka',
      };
    }
    if (s === 'cancelled') {
      return {
        dotColor: 'bg-[#E06C6C]',
        textColor: 'text-[#E6A1A1]',
        label: 'Dibatalkan',
      };
    }
    return {
      dotColor: 'bg-[#9D968C]',
      textColor: 'text-[#B8B1A6]',
      label: 'Draf · belum terbit',
    };
  }, [acara.status, acara.registration_closes_at]);

  // Fase aktif untuk timeline Jadwal di kanan bawah
  const faseJadwalAktif = useMemo(() => {
    const s = String(acara.status || '').toLowerCase();
    if (s === 'finished') return 4;
    const now = new Date();
    const start = acara.start_date ? new Date(acara.start_date) : null;
    const regEnd = acara.registration_closes_at
      ? new Date(acara.registration_closes_at)
      : null;

    if (start && now >= start) return 3;
    if (regEnd && now > regEnd) return 2;
    return 1;
  }, [acara.status, acara.start_date, acara.registration_closes_at]);

  // Tombol utama kanan atas disesuaikan dengan peran & izin
  const aksiUtamaKanan = useMemo(() => {
    if (isKetua) {
      return {
        label: 'Tinjau pengajuan',
        href: `/ketua/acara/${eventSlug}/pengajuan`,
      };
    }
    if (canVerifyPayment) {
      return {
        label: 'Periksa pembayaran',
        href: `/ketua/acara/${eventSlug}/pembayaran`,
      };
    }
    if (canEditMap) {
      return {
        label: 'Editor denah',
        href: `/ketua/acara/${eventSlug}/denah`,
      };
    }
    return null;
  }, [isKetua, canVerifyPayment, canEditMap, eventSlug]);

  async function handleBatalkanReservasi(app) {
    if (!isKetua) return;
    setSedangBatalkanId(app.id);
    setPesan(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('cancel_reservation', {
        p_application_id: app.id,
        p_reason: 'Melewati batas waktu pembayaran',
      });

      if (error) throw error;

      setApplications((prev) =>
        prev.map((item) =>
          item.id === app.id ? { ...item, status: 'cancelled' } : item
        )
      );
      setPesan({
        jenis: 'sukses',
        teks: `Reservasi booth ${app.booths?.code || ''} (${app.business_name}) berhasil dibatalkan.`,
      });
    } catch (err) {
      setPesan(buatGalat('Reservasi gagal dibatalkan', err));
    } finally {
      setSedangBatalkanId(null);
    }
  }

  const persentaseTersedia =
    analisis.totalBooth > 0
      ? Math.min(
          100,
          Math.round((analisis.tersediaCount / analisis.totalBooth) * 100)
        )
      : 0;

  // Cek apakah ada item "Perlu tindakan" yang tampil sesuai peran
  const adaTindakanTampil =
    (isKetua && analisis.submittedCount > 0) ||
    (canVerifyPayment && analisis.paymentReviewCount > 0) ||
    (isKetua && analisis.tagihanLewatTenggat.length > 0) ||
    (isKetua && Boolean(acara.registration_closes_at)) ||
    (isKetua && analisis.desainPerluCekCount > 0);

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
        <div className="max-w-[1320px] mx-auto space-y-6">
          {/* Header Sapaan & Tombol Cepat */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
                <span>
                  {isKetua ? 'KETUA ACARA' : 'PANITIA'} · {acara.name}
                </span>
                <span className="w-7 h-[1px] bg-[#463F35]" />
              </div>

              <h1 className="text-[32px] font-extrabold tracking-tight text-[#F7F4EF] leading-none">
                Halo, {namaDepan}
              </h1>

              <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#17281F] border border-[#244433] text-[11px] font-medium ${infoStatusHeader.textColor}`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${infoStatusHeader.dotColor}`}
                  />
                  {infoStatusHeader.label}
                </span>
                <span className="text-[#8C857B]">
                  {acara.name} ·{' '}
                  {formatRentangTanggal(acara.start_date, acara.end_date)}
                </span>
              </div>
            </div>

            {/* Tombol Aksi Kanan Atas */}
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={`/acara/${eventSlug}`}
                target="_blank"
                className="px-4 py-2.5 rounded-xl bg-[#1C1B19] border border-[#2E2C28] text-xs font-semibold text-[#E8E3DA] hover:bg-[#252320] transition"
              >
                Lihat denah publik
              </Link>
              {aksiUtamaKanan && (
                <Link
                  href={aksiUtamaKanan.href}
                  className="px-4 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 transition"
                >
                  {aksiUtamaKanan.label}
                </Link>
              )}
            </div>
          </div>

          {/* Banner Informasi Khusus Panitia (K21) */}
          {!isKetua && (
            <div className="rounded-2xl bg-[#161E2E] border border-[#2A3B5C] px-5 py-4 flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-[#202D47] border border-[#324770] text-[#8FB0F2] flex items-center justify-center shrink-0 mt-0.5">
                <svg
                  className="w-4 h-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </div>
              <div className="space-y-0.5 text-xs">
                <p className="font-bold text-[#9AB8F5]">
                  {deskripsiIzinPanitia(canVerifyPayment, canEditMap)}
                </p>
                <p className="text-[#B8C4DC] leading-relaxed">
                  Menu lain hanya untuk Ketua atau panitia dengan izin lain.
                  Butuh akses tambahan? Hubungi{' '}
                  <span className="font-semibold text-[#E3ECFF]">
                    {ketuaNama}
                  </span>{' '}
                  (Ketua acara).
                </p>
              </div>
            </div>
          )}

          {/* Notifikasi Feedback */}
          {pesan?.jenis === 'sukses' && (
            <div
              role="status"
              className="p-3.5 rounded-2xl text-xs border bg-[#16261E] border-[#264D39] text-[#A8E6C3]"
            >
              {pesan.teks}
            </div>
          )}

          {/* 4 Kartu Statistik Utama */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Kartu 1: Booth tersedia (Kartu Krem Terang sesuai Figma) */}
            <div
              style={{
                background:
                  'linear-gradient(135deg, #EADBC3 0%, #D6C3A5 100%)',
              }}
              className="rounded-2xl p-5 text-[#171614] shadow-sm flex flex-col justify-between space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#4A4237]">
                <svg
                  className="w-3.5 h-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                </svg>
                <span>Booth tersedia</span>
              </div>

              <div className="text-3xl font-extrabold tracking-tight text-[#171614]">
                {analisis.tersediaCount}{' '}
                <span className="text-xl font-bold text-[#5C5346]">
                  / {analisis.totalBooth}
                </span>
              </div>

              <div className="space-y-2">
                <div className="w-full h-1.5 rounded-full bg-[#171614]/15 overflow-hidden">
                  <div
                    style={{ width: `${persentaseTersedia}%` }}
                    className="h-full rounded-full bg-[#171614]"
                  />
                </div>
                <p className="text-[11px] font-medium text-[#544B3F]">
                  {analisis.dipesanCount} dipesan, {analisis.terisiCount} terisi
                </p>
              </div>
            </div>

            {/* Kartu 2: Menunggu review */}
            <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 flex flex-col justify-between space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#9D968C]">
                <svg
                  className="w-3.5 h-3.5 text-[#8C857B]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
                <span>Menunggu review</span>
              </div>

              {canVerifyPayment ? (
                <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                  {analisis.submittedCount}
                </p>
              ) : (
                <p className="text-sm font-semibold text-[#7D766D]">
                  Tidak ada akses
                </p>
              )}

              <p className="text-[11px] text-[#7D766D]">
                {!canVerifyPayment
                  ? 'perlu izin verifikasi'
                  : analisis.boothBerebutJumlah > 1
                  ? `${analisis.boothBerebutJumlah} untuk booth yang sama`
                  : 'proposal baru masuk'}
              </p>
            </div>

            {/* Kartu 3: Menunggu pembayaran */}
            <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 flex flex-col justify-between space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#9D968C]">
                <svg
                  className="w-3.5 h-3.5 text-[#8C857B]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="2" y="5" width="20" height="14" rx="2" />
                  <line x1="2" y1="10" x2="22" y2="10" />
                </svg>
                <span>Menunggu pembayaran</span>
              </div>

              {canVerifyPayment ? (
                <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                  {analisis.totalMenungguBayar}
                </p>
              ) : (
                <p className="text-sm font-semibold text-[#7D766D]">
                  Tidak ada akses
                </p>
              )}

              <p
                className={`text-[11px] ${
                  analisis.tagihanLewatTenggat.length > 0
                    ? 'text-[#E08A9B] font-semibold'
                    : 'text-[#7D766D]'
                }`}
              >
                {!canVerifyPayment
                  ? 'perlu izin verifikasi'
                  : analisis.tagihanLewatTenggat.length > 0
                  ? `${analisis.tagihanLewatTenggat.length} lewat tenggat`
                  : `${analisis.paymentReviewCount} siap diverifikasi`}
              </p>
            </div>

            {/* Kartu 4: Terkonfirmasi */}
            <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 flex flex-col justify-between space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#9D968C]">
                <svg
                  className="w-3.5 h-3.5 text-[#8C857B]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>Terkonfirmasi</span>
              </div>

              {canVerifyPayment ? (
                <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                  {analisis.confirmedCount}
                </p>
              ) : (
                <p className="text-sm font-semibold text-[#7D766D]">
                  Tidak ada akses
                </p>
              )}

              <p className="text-[11px] text-[#7D766D]">
                {canVerifyPayment
                  ? `${formatRupiah(analisis.totalPemasukan)} masuk`
                  : 'perlu izin verifikasi'}
              </p>
            </div>
          </div>

          {/* Grid Utama 2 Kolom (Kiri Perlu tindakan 7 Kolom, Kanan Denah & Jadwal 5 Kolom) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* KOLOM KIRI: Perlu tindakan */}
            <section className="lg:col-span-7 bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-4">
              <h2 className="text-base font-bold text-[#F5F2EC]">
                Perlu tindakan
              </h2>

              <div className="space-y-3">
                {/* Item 1: Proposal menunggu review (Khusus Ketua) */}
                {isKetua && analisis.submittedCount > 0 && (
                  <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-[#1D1C19] border border-[#292724]">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#1B2234] border border-[#293552] flex items-center justify-center text-[#7FA6F7] shrink-0">
                        <svg
                          className="w-4 h-4"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <polyline points="14 2 14 8 20 8" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#F5F2EC]">
                          {analisis.submittedCount} proposal menunggu review
                        </p>
                        <p className="text-[11px] text-[#8C857B] truncate mt-0.5">
                          {analisis.boothBerebutKode
                            ? `${analisis.boothBerebutJumlah} tenant mengajukan booth ${analisis.boothBerebutKode} yang sama`
                            : 'Periksa kelayakan usaha dan pilih tenant terbaik'}
                        </p>
                      </div>
                    </div>

                    <Link
                      href={`/ketua/acara/${eventSlug}/pengajuan`}
                      className="px-4 py-2 rounded-xl bg-[#252320] border border-[#34312D] text-xs font-semibold text-[#E8E3DA] hover:bg-[#2E2C28] shrink-0 transition"
                    >
                      Tinjau
                    </Link>
                  </div>
                )}

                {/* Item 2: Bukti transfer menunggu verifikasi (Ketua & Panitia izin verifikasi) */}
                {canVerifyPayment && analisis.paymentReviewCount > 0 && (
                  <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-[#1D1C19] border border-[#292724]">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#1B2234] border border-[#293552] flex items-center justify-center text-[#7FA6F7] shrink-0">
                        <svg
                          className="w-4 h-4"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <rect x="2" y="5" width="20" height="14" rx="2" />
                          <line x1="2" y1="10" x2="22" y2="10" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#F5F2EC]">
                          {analisis.paymentReviewCount} bukti transfer menunggu
                          verifikasi
                        </p>
                        <p className="text-[11px] text-[#8C857B] truncate mt-0.5">
                          Diunggah tepat waktu, bisa diperiksa sekarang
                        </p>
                      </div>
                    </div>

                    <Link
                      href={`/ketua/acara/${eventSlug}/pembayaran`}
                      className="px-4 py-2 rounded-xl bg-[#252320] border border-[#34312D] text-xs font-semibold text-[#E8E3DA] hover:bg-[#2E2C28] shrink-0 transition"
                    >
                      Periksa
                    </Link>
                  </div>
                )}

                {/* Item 3: Tagihan lewat tenggat (Khusus Ketua) */}
                {isKetua &&
                  analisis.tagihanLewatTenggat.map((app) => (
                    <div
                      key={app.id}
                      className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-[#221919] border border-[#3D2526]"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#331D1E] border border-[#52292B] flex items-center justify-center text-[#E87A7A] shrink-0">
                          <svg
                            className="w-4 h-4"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                            <line x1="12" y1="9" x2="12" y2="13" />
                            <line x1="12" y1="17" x2="12.01" y2="17" />
                          </svg>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#F5F2EC]">
                            Tagihan {app.booths?.code || 'Booth'} lewat tenggat
                          </p>
                          <p className="text-[11px] text-[#A89A9A] truncate mt-0.5">
                            {app.business_name} belum mengunggah bukti sejak{' '}
                            {formatTanggalJamWib(app.payment_deadline)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={sedangBatalkanId === app.id}
                        onClick={() => handleBatalkanReservasi(app)}
                        className="px-4 py-2 rounded-xl bg-[#4D2526] border border-[#6E3436] text-xs font-semibold text-[#F5C6C6] hover:bg-[#5E2D2F] disabled:opacity-50 shrink-0 transition"
                      >
                        {sedangBatalkanId === app.id
                          ? 'Membatalkan...'
                          : 'Batalkan reservasi'}
                      </button>
                    </div>
                  ))}

                {/* Item 4: Info tenggat pendaftaran (Khusus Ketua) */}
                {isKetua && acara.registration_closes_at && (
                  <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-[#1D1C19] border border-[#292724]">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#2B1F27] border border-[#452F3E] flex items-center justify-center text-[#D694AF] shrink-0">
                        <svg
                          className="w-4 h-4"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <circle cx="12" cy="12" r="10" />
                          <polyline points="12 6 12 12 16 14" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#F5F2EC]">
                          Pendaftaran tutup{' '}
                          {formatTanggalLengkap(acara.registration_closes_at)}
                        </p>
                        <p className="text-[11px] text-[#8C857B] truncate mt-0.5">
                          Pengajuan yang sudah masuk tetap bisa diproses
                        </p>
                      </div>
                    </div>

                    <Link
                      href={`/ketua/acara/${eventSlug}/acara-kontak`}
                      className="px-4 py-2 rounded-xl bg-[#252320] border border-[#34312D] text-xs font-semibold text-[#E8E3DA] hover:bg-[#2E2C28] shrink-0 transition"
                    >
                      Atur periode
                    </Link>
                  </div>
                )}

                {/* Item 5: Tampilan papan nama booth perlu dicek (Khusus Ketua) */}
                {isKetua && analisis.desainPerluCekCount > 0 && (
                  <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-[#1D1C19] border border-[#292724]">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#2B1F27] border border-[#452F3E] flex items-center justify-center text-[#D694AF] shrink-0">
                        <svg
                          className="w-4 h-4"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <circle cx="12" cy="12" r="10" />
                          <polyline points="12 6 12 12 16 14" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#F5F2EC]">
                          {analisis.desainPerluCekCount} tampilan booth perlu
                          dicek
                        </p>
                        <p className="text-[11px] text-[#8C857B] truncate mt-0.5">
                          {analisis.desainPertamaKode
                            ? `Papan nama ${analisis.desainPertamaKode} memakai simbol atau huruf kapital berlebihan`
                            : 'Ada kustomisasi booth tenant yang perlu ditinjau'}
                        </p>
                      </div>
                    </div>

                    <Link
                      href={`/ketua/acara/${eventSlug}/pengajuan`}
                      className="px-4 py-2 rounded-xl bg-[#252320] border border-[#34312D] text-xs font-semibold text-[#E8E3DA] hover:bg-[#2E2C28] shrink-0 transition"
                    >
                      Cek tampilan
                    </Link>
                  </div>
                )}

                {/* Empty state jika tidak ada tindakan mendesak */}
                {!adaTindakanTampil && (
                  <div className="py-10 text-center text-xs text-[#7D766D]">
                    Semua tugas sudah tertangani. Tidak ada tindakan mendesak
                    saat ini.
                  </div>
                )}
              </div>
            </section>

            {/* KOLOM KANAN: Denah saat ini & Jadwal */}
            <div className="lg:col-span-5 space-y-6">
              {/* Kartu 1: Denah saat ini (Mini-map live) */}
              <section className="bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#F5F2EC]">
                    Denah saat ini
                  </h2>
                  <span className="text-[11px] text-[#8C857B]">
                    {acara.first_approved_at
                      ? `Terkunci sejak ${formatTanggalPendek(
                          acara.first_approved_at
                        )}`
                      : 'Belum terkunci'}
                  </span>
                </div>

                {/* Kanvas Mini Denah */}
                {canEditMap ? (
                  <Link
                    href={`/ketua/acara/${eventSlug}/denah`}
                    className="block rounded-xl bg-[#131312] border border-[#262422] p-4 hover:border-[#3A3732] transition"
                  >
                    {/* Panggung */}
                    <div className="w-36 mx-auto mb-3.5 py-1 rounded bg-[#23211E] border border-[#322F2A] text-center text-[9px] font-bold tracking-[0.18em] text-[#9D968C] uppercase">
                      PANGGUNG
                    </div>

                    {/* Grid Booth */}
                    {analisis.boothDenganStatus.length === 0 ? (
                      <div className="py-8 text-center text-[11px] text-[#6E6860]">
                        Belum ada booth di denah. Klik untuk membuka editor.
                      </div>
                    ) : (
                      <div className="grid grid-cols-8 gap-1.5">
                        {analisis.boothDenganStatus.slice(0, 32).map((b) => {
                          let styleBooth =
                            'bg-[#17281F] border-[#264A37] text-[#8EE3B1]';
                          if (b.statusDenah === 'dipesan') {
                            styleBooth =
                              'bg-[#2C2316] border-[#523F22] text-[#E8C587]';
                          } else if (
                            b.statusDenah === 'terisi' ||
                            b.statusDenah === 'ditutup'
                          ) {
                            styleBooth =
                              'bg-[#1B1A18] border-[#262422] text-[#5C5750]';
                          }

                          return (
                            <div
                              key={b.id}
                              className={`aspect-square rounded border flex flex-col items-center justify-center leading-none ${styleBooth}`}
                            >
                              <span className="text-[8px] font-bold">
                                {b.code}
                              </span>
                              <span className="text-[6px] opacity-70 mt-0.5">
                                {b.statusDenah === 'tersedia'
                                  ? 'Kosong'
                                  : b.statusDenah === 'dipesan'
                                  ? 'Dipesan'
                                  : 'Terisi'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Pintu Masuk */}
                    <div className="w-28 mx-auto mt-3.5 py-0.5 rounded bg-[#1E1C19] border border-[#2C2A26] text-center text-[8px] font-semibold tracking-[0.14em] text-[#7D766D] uppercase">
                      PINTU MASUK
                    </div>
                  </Link>
                ) : (
                  <div className="block rounded-xl bg-[#131312] border border-[#262422] p-4">
                    {/* Panggung */}
                    <div className="w-36 mx-auto mb-3.5 py-1 rounded bg-[#23211E] border border-[#322F2A] text-center text-[9px] font-bold tracking-[0.18em] text-[#9D968C] uppercase">
                      PANGGUNG
                    </div>

                    {/* Grid Booth */}
                    {analisis.boothDenganStatus.length === 0 ? (
                      <div className="py-8 text-center text-[11px] text-[#6E6860]">
                        Belum ada booth di denah.
                      </div>
                    ) : (
                      <div className="grid grid-cols-8 gap-1.5">
                        {analisis.boothDenganStatus.slice(0, 32).map((b) => {
                          let styleBooth =
                            'bg-[#17281F] border-[#264A37] text-[#8EE3B1]';
                          if (b.statusDenah === 'dipesan') {
                            styleBooth =
                              'bg-[#2C2316] border-[#523F22] text-[#E8C587]';
                          } else if (
                            b.statusDenah === 'terisi' ||
                            b.statusDenah === 'ditutup'
                          ) {
                            styleBooth =
                              'bg-[#1B1A18] border-[#262422] text-[#5C5750]';
                          }

                          return (
                            <div
                              key={b.id}
                              className={`aspect-square rounded border flex flex-col items-center justify-center leading-none ${styleBooth}`}
                            >
                              <span className="text-[8px] font-bold">
                                {b.code}
                              </span>
                              <span className="text-[6px] opacity-70 mt-0.5">
                                {b.statusDenah === 'tersedia'
                                  ? 'Kosong'
                                  : b.statusDenah === 'dipesan'
                                  ? 'Dipesan'
                                  : 'Terisi'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Pintu Masuk */}
                    <div className="w-28 mx-auto mt-3.5 py-0.5 rounded bg-[#1E1C19] border border-[#2C2A26] text-center text-[8px] font-semibold tracking-[0.14em] text-[#7D766D] uppercase">
                      PINTU MASUK
                    </div>
                  </div>
                )}
              </section>

              {/* Kartu 2: Jadwal */}
              <section className="bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-4">
                <h2 className="text-base font-bold text-[#F5F2EC]">Jadwal</h2>

                <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-[1px] before:bg-[#2E2C28]">
                  {/* Fase 1: Pendaftaran dibuka */}
                  <div className="relative">
                    <span
                      className={`absolute -left-5 top-1 w-2.5 h-2.5 rounded-full border-2 ${
                        faseJadwalAktif === 1
                          ? 'bg-[#F7F4EF] border-[#F7F4EF]'
                          : 'bg-[#181715] border-[#4A463F]'
                      }`}
                    />
                    <p
                      className={`text-xs font-bold ${
                        faseJadwalAktif === 1
                          ? 'text-[#F5F2EC]'
                          : 'text-[#B8B1A6]'
                      }`}
                    >
                      Pendaftaran dibuka
                    </p>
                    <p className="text-[11px] text-[#7D766D] mt-0.5">
                      {acara.registration_opens_at || acara.registration_closes_at
                        ? `${formatTanggalPendek(
                            acara.registration_opens_at || acara.created_at
                          )} – ${formatTanggalLengkap(
                            acara.registration_closes_at
                          )}`
                        : 'Mengikuti status terbit acara'}
                    </p>
                  </div>

                  {/* Fase 2: Batas kustomisasi booth (H-1 WIB) */}
                  <div className="relative">
                    <span
                      className={`absolute -left-5 top-1 w-2.5 h-2.5 rounded-full border-2 ${
                        faseJadwalAktif === 2
                          ? 'bg-[#F7F4EF] border-[#F7F4EF]'
                          : 'bg-[#181715] border-[#4A463F]'
                      }`}
                    />
                    <p
                      className={`text-xs font-bold ${
                        faseJadwalAktif === 2
                          ? 'text-[#F5F2EC]'
                          : 'text-[#B8B1A6]'
                      }`}
                    >
                      Batas kustomisasi booth
                    </p>
                    <p className="text-[11px] text-[#7D766D] mt-0.5">
                      {formatTanggalLengkap(hitungHMinSatu(acara.start_date))}
                    </p>
                  </div>

                  {/* Fase 3: Hari acara */}
                  <div className="relative">
                    <span
                      className={`absolute -left-5 top-1 w-2.5 h-2.5 rounded-full border-2 ${
                        faseJadwalAktif === 3
                          ? 'bg-[#F7F4EF] border-[#F7F4EF]'
                          : 'bg-[#181715] border-[#4A463F]'
                      }`}
                    />
                    <p
                      className={`text-xs font-bold ${
                        faseJadwalAktif === 3
                          ? 'text-[#F5F2EC]'
                          : 'text-[#B8B1A6]'
                      }`}
                    >
                      Hari acara
                    </p>
                    <p className="text-[11px] text-[#7D766D] mt-0.5">
                      {formatRentangTanggal(acara.start_date, acara.end_date)}
                    </p>
                  </div>

                  {/* Fase 4: Feedback & evaluasi */}
                  <div className="relative">
                    <span
                      className={`absolute -left-5 top-1 w-2.5 h-2.5 rounded-full border-2 ${
                        faseJadwalAktif === 4
                          ? 'bg-[#F7F4EF] border-[#F7F4EF]'
                          : 'bg-[#181715] border-[#4A463F]'
                      }`}
                    />
                    <p
                      className={`text-xs font-bold ${
                        faseJadwalAktif === 4
                          ? 'text-[#F5F2EC]'
                          : 'text-[#B8B1A6]'
                      }`}
                    >
                      Feedback &amp; evaluasi
                    </p>
                    <p className="text-[11px] text-[#7D766D] mt-0.5">
                      setelah ditandai Selesai
                    </p>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
      <PopupGalat pesan={pesan} onTutup={() => setPesan(null)} />
    </KetuaLayout>
  );
}