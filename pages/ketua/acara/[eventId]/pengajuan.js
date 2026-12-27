import { useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import PopupGalat from '../../../../components/ketua/PopupGalat';
import { buatGalat } from '../../../../components/ketua/pesanGalat';
import BingkaiDialog from '../../../../components/ketua/BingkaiDialog';
import DialogKonfirmasi from '../../../../components/ketua/DialogKonfirmasi';
import {
  formatRupiah,
  formatTanggalLengkap,
  formatTanggalPendek,
} from '../../../../components/ketua/format';
import { bukaFileSementara } from '../../../../components/ketua/fileSementara';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';
import { BUCKET } from '@/lib/storage';
import { STATUS_PENGAJUAN } from '@/lib/label';

const STATUS_MENUNGGU = ['submitted'];
const STATUS_DISETUJUI = ['approved', 'accepted', 'awaiting_payment', 'payment_review', 'paid', 'confirmed', 'completed'];
const STATUS_DITOLAK = ['rejected', 'declined'];

const PRESET_ALASAN_TOLAK_DASAR = [
  {
    label: 'Proposal kurang lengkap',
    template:
      'Dokumen proposal yang dilampirkan belum memuat informasi produk dan kebutuhan teknis booth secara lengkap.',
  },
  {
    label: 'Produk tidak sesuai tema',
    template:
      'Produk atau konsep usaha yang diajukan belum sesuai dengan tema dan ketentuan acara ini.',
  },
  {
    label: 'Lainnya',
    template: '',
  },
];

function ambilBarisBooth(kode) {
  const match = String(kode || '').trim().match(/^([A-Za-z]+)/);
  return match ? match[1].toUpperCase() : '';
}

function kategorikanStatus(status) {
  const s = String(status || '').toLowerCase();
  if (STATUS_MENUNGGU.includes(s)) return 'pending';
  if (STATUS_DISETUJUI.includes(s)) return 'approved';
  if (STATUS_DITOLAK.includes(s)) return 'rejected';
  return 'ended'; // resigned, awaiting_refund, refunded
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
    console.error('[pengajuan] Gagal memuat profil ketua:', errProfil);
  }
  if (errAcaraSaya) {
    console.error('[pengajuan] Gagal memuat daftar acara saya:', errAcaraSaya);
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    eventId
  );

  const queryAcara = supabase.from('events').select('*');
  const { data: acara, error: errAcara } = isUuid
    ? await queryAcara.eq('id', eventId).single()
    : await queryAcara.eq('slug', eventId).single();

  if (errAcara || !acara) {
    if (errAcara) {
      console.error('[pengajuan] Gagal memuat acara:', errAcara);
    }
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

  if (member.role !== 'ketua') {
    return {
      redirect: {
        destination: `/ketua/acara/${acara.slug || acara.id}`,
        permanent: false,
      },
    };
  }

  const { data: daftarPengajuan, error: errPengajuan } = await supabase
    .from('applications')
    .select(
      `
      *,
      booths (
        id,
        code,
        w_pct,
        h_pct,
        price
      )
    `
    )
    .eq('event_id', acara.id)
    .order('created_at', { ascending: true });

  if (errPengajuan) {
    console.error('[pengajuan] Gagal memuat daftar pengajuan:', errPengajuan);
  }

  const pengajuanAktif = (daftarPengajuan || []).filter(
    (p) => !['cancelled', 'withdrawn'].includes(String(p.status || '').toLowerCase())
  );

  const vendorIds = Array.from(
    new Set(
      pengajuanAktif
        .map((p) => p.tenant_id || p.vendor_id || p.user_id)
        .filter(Boolean)
    )
  );

  let mapProfilVendor = {};
  let mapRiwayatVendor = {};
  let mapReviewFlags = {};

  if (vendorIds.length > 0) {
    const [
      { data: profilVendors, error: errProfilVendors },
      { data: riwayatLain, error: errRiwayatLain },
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, phone_wa')
        .in('id', vendorIds),
      supabase
        .from('applications')
        .select('id, tenant_id, status, events(name), tenant_evaluations(attendance, cleanliness, compliance, incident)')
        .neq('event_id', acara.id)
        .in('tenant_id', vendorIds)
        .in('status', ['confirmed']),
    ]);

    if (errProfilVendors) {
      console.error('[pengajuan] Gagal memuat profil tenant:', errProfilVendors);
    }
    if (errRiwayatLain) {
      console.error('[pengajuan] Gagal memuat riwayat tenant:', errRiwayatLain);
    }

    (profilVendors || []).forEach((pv) => {
      mapProfilVendor[pv.id] = pv;
    });

    (riwayatLain || []).forEach((r) => {
      const uid = r.tenant_id;
      if (!uid || !vendorIds.includes(uid)) return;
      if (!mapRiwayatVendor[uid]) mapRiwayatVendor[uid] = [];
      const ev = Array.isArray(r.tenant_evaluations)
        ? r.tenant_evaluations[0]
        : r.tenant_evaluations;
      const catatanEv = ev
        ? `Evaluasi: ${ev.attendance}, kebersihan ${ev.cleanliness}, kepatuhan ${ev.compliance}${ev.incident ? ` (${ev.incident})` : ''}.`
        : null;
      mapRiwayatVendor[uid].push({
        eventName: r.events?.name || 'Acara sebelumnya',
        note: catatanEv,
      });
    });
  }

  if (member.role === 'ketua') {
    const { data: reviewFlags, error: errReviewFlags } = await supabase.rpc('tenant_review_flags', {
      p_event_id: acara.id,
    });
    if (errReviewFlags) {
      console.error('[pengajuan] Gagal memuat tenant_review_flags:', errReviewFlags);
    }
    (reviewFlags || []).forEach((flag) => {
      mapReviewFlags[flag.tenant_id] = {
        needs_review: Boolean(flag.needs_review),
        verified_reports: Number(flag.verified_reports) || 0,
      };
    });
  }

  const pengajuanLengkap = pengajuanAktif.map((p) => {
    const uid = p.tenant_id || p.vendor_id || p.user_id;
    const profilPemilik = (uid && mapProfilVendor[uid]) || {};
    const riwayat = (uid && mapRiwayatVendor[uid]) || [];
    const flagReview = (uid && mapReviewFlags[uid]) || {
      needs_review: false,
      verified_reports: 0,
    };

    return {
      ...p,
      owner_name:
        p.owner_name ||
        p.applicant_name ||
        profilPemilik.full_name ||
        'Pemilik Usaha',
      owner_phone:
        p.phone ||
        p.contact_phone ||
        profilPemilik.phone_wa ||
        profilPemilik.phone ||
        '-',
      business_name:
        p.business_name ||
        p.brand_name ||
        p.title ||
        'Usaha Tanpa Nama',
      category: p.category || p.business_category || 'Umum',
      description:
        p.description ||
        p.product_description ||
        'Tidak ada deskripsi usaha yang dilampirkan.',
      locked_price:
        p.locked_price ?? p.price_snapshot ?? p.price ?? p.booths?.price ?? 0,
      riwayat_tenant: riwayat,
      needs_review: flagReview.needs_review,
      verified_reports: flagReview.verified_reports,
    };
  });

  return {
    props: {
      acara,
      acaraSaya: acaraSaya || [],
      member,
      profil: profil
        ? { ...profil, email: claims.email || '' }
        : { full_name: 'Ketua', email: claims.email || '' },
      pengajuanAwal: pengajuanLengkap,
    },
  };
}

export default function PengajuanPage({
  acara,
  acaraSaya,
  member,
  profil,
  pengajuanAwal,
}) {
  const router = useRouter();
  const [daftar, setDaftar] = useState(pengajuanAwal);
  const [tabAktif, setTabAktif] = useState('pending');
  const [selectedId, setSelectedId] = useState(() => {
    const pertamaPending = pengajuanAwal.find(
      (p) => kategorikanStatus(p.status) === 'pending'
    );
    return pertamaPending?.id || pengajuanAwal[0]?.id || null;
  });

  const [sedangProses, setSedangProses] = useState(false);
  const [sedangBukaProposal, setSedangBukaProposal] = useState(false);
  const [modalSetujui, setModalSetujui] = useState(false);
  const [modalTolak, setModalTolak] = useState(false);
  const [presetAlasan, setPresetAlasan] = useState(
    PRESET_ALASAN_TOLAK_DASAR[0].label
  );
  const [alasanTolak, setAlasanTolak] = useState('');
  const [pesan, setPesan] = useState(null);

  const isDraft = String(acara.status || '').toLowerCase() === 'draft';
  const bolehKelola = member?.role === 'ketua';
  // approve_application dan reject_application hanya menerima acara Terbit.
  const isPublished = acara.status === 'published';
  const bisaAmbilKeputusan = bolehKelola && isPublished;

  const hitunganTab = useMemo(() => {
    const res = { pending: 0, approved: 0, rejected: 0, ended: 0 };
    daftar.forEach((item) => {
      const kat = kategorikanStatus(item.status);
      res[kat] += 1;
    });
    return res;
  }, [daftar]);

  const daftarTersaring = useMemo(() => {
    return daftar.filter((item) => kategorikanStatus(item.status) === tabAktif);
  }, [daftar, tabAktif]);

  const konflikBoothMap = useMemo(() => {
    const map = {};
    daftar.forEach((item) => {
      if (kategorikanStatus(item.status) !== 'pending') return;
      const kode = item.booths?.code || item.booth_code;
      const bId = item.booth_id || kode;
      if (!bId) return;
      if (!map[bId]) {
        map[bId] = { code: kode || 'Booth', items: [] };
      }
      map[bId].items.push(item);
    });
    return map;
  }, [daftar]);

  const daftarKonflikGanda = useMemo(() => {
    return Object.values(konflikBoothMap).filter((g) => g.items.length > 1);
  }, [konflikBoothMap]);

  const itemTerpilih =
    daftarTersaring.find((i) => i.id === selectedId) ||
    daftarTersaring[0] ||
    null;

  function gantiTab(tabBaru) {
    setTabAktif(tabBaru);
    setPesan(null);
    const kandidat = daftar.find((i) => kategorikanStatus(i.status) === tabBaru);
    setSelectedId(kandidat?.id || null);
  }

  function tutupModalTolak() {
    if (sedangProses) return;
    setModalTolak(false);
    setAlasanTolak('');
    setPresetAlasan(
      presetAlasanTolak[0]?.label || PRESET_ALASAN_TOLAK_DASAR[0].label
    );
  }

  async function handleBukaProposal(item) {
    const pathFile =
      item.proposal_path || item.proposal_file_path || item.document_path;
    if (!pathFile) {
      setPesan(buatGalat('Proposal gagal dibuka', 'File proposal tidak ditemukan.'));
      return;
    }

    setSedangBukaProposal(true);
    setPesan(null);

    await bukaFileSementara(createClient(), BUCKET.PROPOSAL, pathFile, {
      onGalat: (err) => setPesan(buatGalat('Proposal gagal dibuka', err)),
    });
    setSedangBukaProposal(false);
  }

  async function handleSetujui() {
    if (!itemTerpilih || !bisaAmbilKeputusan || sedangProses) return;

    setSedangProses(true);
    setPesan(null);

    try {
      const supabase = createClient();

      const { data: updatedApp, error: rpcErr } = await supabase.rpc(
        'approve_application',
        {
          p_application_id: itemTerpilih.id,
        }
      );

      if (rpcErr) throw rpcErr;

      const daftarBaru = daftar.map((item) => {
        if (item.id === itemTerpilih.id) {
          return {
            ...item,
            ...(updatedApp || {}),
            status: updatedApp?.status || 'awaiting_payment',
          };
        }
        if (
          itemTerpilih.booth_id &&
          item.booth_id === itemTerpilih.booth_id &&
          kategorikanStatus(item.status) === 'pending'
        ) {
          return {
            ...item,
            status: 'rejected',
            rejected_reason: 'Booth telah disetujui untuk pengaju lain',
            rejection_reason: 'Booth telah disetujui untuk tenant lain.',
          };
        }
        return item;
      });

      setDaftar(daftarBaru);
      setModalSetujui(false);
      const sisaPending = daftarBaru.filter(
        (i) => kategorikanStatus(i.status) === 'pending'
      );
      setSelectedId(sisaPending[0]?.id || null);
      setPesan({
        jenis: 'sukses',
        teks: `Pengajuan ${itemTerpilih.business_name} disetujui.`,
      });
    } catch (err) {
      setPesan(buatGalat('Pengajuan gagal disetujui', err));
    } finally {
      setSedangProses(false);
    }
  }

  async function handleTolak(e) {
    e.preventDefault();
    if (!itemTerpilih || !bisaAmbilKeputusan) return;

    const alasan = alasanTolak.trim();
    if (!alasan) return;

    setSedangProses(true);
    setPesan(null);

    try {
      const supabase = createClient();

      const { data: updatedApp, error: rpcErr } = await supabase.rpc(
        'reject_application',
        {
          p_application_id: itemTerpilih.id,
          p_reason: alasan,
        }
      );

      if (rpcErr) throw rpcErr;

      const daftarBaru = daftar.map((item) =>
        item.id === itemTerpilih.id
          ? {
              ...item,
              ...(updatedApp || {}),
              status: updatedApp?.status || 'rejected',
              rejected_reason: updatedApp?.rejected_reason ?? alasan,
              rejection_reason: alasan,
            }
          : item
      );

      setDaftar(daftarBaru);
      setModalTolak(false);
      setAlasanTolak('');
      setPresetAlasan(
        presetAlasanTolak[0]?.label || PRESET_ALASAN_TOLAK_DASAR[0].label
      );

      const sisaTab = daftarBaru.filter(
        (i) => kategorikanStatus(i.status) === tabAktif
      );
      setSelectedId(sisaTab[0]?.id || null);
      setPesan({
        jenis: 'sukses',
        teks: `Pengajuan ${itemTerpilih.business_name} telah ditolak.`,
      });
    } catch (err) {
      setPesan(buatGalat('Pengajuan gagal ditolak', err));
    } finally {
      setSedangProses(false);
    }
  }

  const lebarLahan = Number(acara.area_width_m) || 40;
  const panjangLahan = Number(acara.area_length_m) || 25;
  const tanggalTutup = formatTanggalLengkap(
    acara.registration_closes_at ||
      acara.registration_deadline ||
      acara.registration_end ||
      acara.start_date,
    null
  );
  const tanggalDraf = formatTanggalLengkap(
    acara.updated_at || acara.created_at,
    null
  );

  const kodeBoothTerpilih =
    itemTerpilih?.booths?.code || itemTerpilih?.booth_code || '-';

  const barisBooth = ambilBarisBooth(kodeBoothTerpilih);
  const jumlahTerisiBaris = barisBooth
    ? daftar.filter(
        (item) =>
          ['awaiting_payment', 'payment_review', 'confirmed'].includes(
            String(item.status || '').toLowerCase()
          ) &&
          ambilBarisBooth(item.booths?.code || item.booth_code) === barisBooth
      ).length
    : 0;
  const presetAlasanTolak =
    jumlahTerisiBaris > 0
      ? [
          {
            label: `Baris ${barisBooth} sudah terisi`,
            template: `Baris ${barisBooth} sudah terisi ${jumlahTerisiBaris} tenant. Silakan ajukan booth di baris lain.`,
          },
          ...PRESET_ALASAN_TOLAK_DASAR,
        ]
      : PRESET_ALASAN_TOLAK_DASAR;

  const lebarBoothM = itemTerpilih?.booths?.w_pct
    ? Math.max(1, Math.round((itemTerpilih.booths.w_pct / 100) * lebarLahan))
    : 3;
  const panjangBoothM = itemTerpilih?.booths?.h_pct
    ? Math.max(1, Math.round((itemTerpilih.booths.h_pct / 100) * panjangLahan))
    : 3;

  const pathProposalTerpilih =
    itemTerpilih?.proposal_path ||
    itemTerpilih?.proposal_file_path ||
    itemTerpilih?.document_path ||
    '';
  const namaFileProposal = pathProposalTerpilih
    ? String(pathProposalTerpilih).split('/').pop()
    : `Proposal-${String(itemTerpilih?.business_name || 'Tenant').replace(/\s+/g, '')}.pdf`;

  const jumlahPesaing = itemTerpilih
    ? (konflikBoothMap[itemTerpilih.booth_id || kodeBoothTerpilih]?.items || [])
        .filter((i) => i.id !== itemTerpilih.id).length
    : 0;
  const persetujuanPertama =
    !acara.first_approved_at &&
    hitunganTab.approved === 0 &&
    hitunganTab.ended === 0;

  const kategoriTerpilih = itemTerpilih
    ? kategorikanStatus(itemTerpilih.status)
    : 'pending';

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
          {/* Header Halaman + Filter Tab Kanan */}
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
                Pengajuan
              </h1>
              <p className="text-xs text-[#8E877D] pt-1">
                {hitunganTab.pending} menunggu review
                {isDraft
                  ? tanggalDraf
                    ? ` · acara Draf sejak ${tanggalDraf}`
                    : ' · acara sedang Draf'
                  : tanggalTutup
                    ? ` · pendaftaran tutup ${tanggalTutup}`
                    : ''}
              </p>
            </div>

            {/* Tab Filter Status */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => gantiTab('pending')}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                  tabAktif === 'pending'
                    ? 'bg-[#F3EFEA] text-[#171715]'
                    : 'bg-[#1C1B19] border border-[#2C2A27] text-[#B8B1A6] hover:text-[#F3EFEA]'
                }`}
              >
                Menunggu Review ({hitunganTab.pending})
              </button>
              <button
                type="button"
                onClick={() => gantiTab('approved')}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                  tabAktif === 'approved'
                    ? 'bg-[#F3EFEA] text-[#171715]'
                    : 'bg-[#1C1B19] border border-[#2C2A27] text-[#B8B1A6] hover:text-[#F3EFEA]'
                }`}
              >
                Disetujui ({hitunganTab.approved})
              </button>
              <button
                type="button"
                onClick={() => gantiTab('rejected')}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                  tabAktif === 'rejected'
                    ? 'bg-[#F3EFEA] text-[#171715]'
                    : 'bg-[#1C1B19] border border-[#2C2A27] text-[#B8B1A6] hover:text-[#F3EFEA]'
                }`}
              >
                Ditolak ({hitunganTab.rejected})
              </button>
              {hitunganTab.ended > 0 && (
                <button
                  type="button"
                  onClick={() => gantiTab('ended')}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                    tabAktif === 'ended'
                      ? 'bg-[#F3EFEA] text-[#171715]'
                      : 'bg-[#1C1B19] border border-[#2C2A27] text-[#B8B1A6] hover:text-[#F3EFEA]'
                  }`}
                >
                  Mundur &amp; Refund ({hitunganTab.ended})
                </button>
              )}
            </div>
          </div>

          {/* Banner K17: Review Dijeda (Acara Draf) */}
          {isDraft && (
            <div className="rounded-2xl bg-[#1A202C] border border-[#2B374D] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="mt-0.5 text-[#88A8E6] shrink-0">
                  <svg
                    className="w-5 h-5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#DCE6F7]">
                    Review dijeda: acara sedang Draf
                  </p>
                  <p className="text-xs text-[#9BB0D4] leading-relaxed">
                    Pengajuan yang sudah masuk tetap tersimpan dengan status
                    Menunggu Review. Setujui dan Tolak aktif lagi setelah denah
                    diterbitkan ulang. Pengajuan baru ditutup sementara.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  router.push(
                    `/ketua/acara/${acara.slug || acara.id}/denah`
                  )
                }
                className="px-4 py-2.5 rounded-xl bg-[#273142] border border-[#3B4A63] text-xs font-bold text-[#E6EEFA] hover:bg-[#323F54] transition shrink-0 self-start sm:self-center"
              >
                Buka editor denah
              </button>
            </div>
          )}

          {/* Notifikasi Feedback Aksi */}
          {pesan?.jenis === 'sukses' && (
            <div
              role="status"
              className="p-3.5 rounded-2xl text-xs border bg-[#16261E] border-[#264D39] text-[#A8E6C3]"
            >
              {pesan.teks}
            </div>
          )}

          {/* Grid Utama 2 Kolom (Tabel Kiri 7 Kolom + Detail Kanan 5 Kolom) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Kolom Kiri: Tabel Daftar Pengajuan */}
            <div className="lg:col-span-7 bg-[#191816] rounded-2xl border border-[#2B2927] overflow-hidden">
              <div className="grid grid-cols-12 px-5 py-3.5 border-b border-[#262422] text-[11px] font-medium text-[#8C857B]">
                <div className="col-span-5">Usaha</div>
                <div className="col-span-2">Booth</div>
                <div className="col-span-3">Kategori</div>
                <div className="col-span-2 text-right">Dikirim</div>
              </div>

              {daftarTersaring.length === 0 ? (
                <div className="px-6 py-14 text-center text-xs text-[#9D968C]">
                  Belum ada pengajuan pada kategori ini.
                </div>
              ) : (
                <div className="divide-y divide-[#242220]">
                  {daftarTersaring.map((item) => {
                    const terpilih = itemTerpilih?.id === item.id;
                    const kodeBooth =
                      item.booths?.code || item.booth_code || '-';
                    const bId = item.booth_id || kodeBooth;
                    const konflikGanda =
                      tabAktif === 'pending' &&
                      (konflikBoothMap[bId]?.items?.length || 0) > 1;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`w-full text-left grid grid-cols-12 items-start px-5 py-4 transition ${
                          terpilih ? 'bg-[#26221D]' : 'hover:bg-[#1F1D1B]'
                        }`}
                      >
                        <div className="col-span-5 pr-3">
                          <p className="text-sm font-bold text-[#F5F2EC] leading-snug">
                            {item.business_name}
                          </p>
                          <p className="text-xs text-[#8C857B] mt-0.5">
                            {item.owner_name}
                          </p>
                          {item.needs_review && (
                            <span className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-0.5 rounded-full bg-[#361D1E] text-[#F28B8B] text-[11px] font-semibold">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#E05252]" />
                              Perlu Ditinjau
                            </span>
                          )}
                        </div>

                        <div className="col-span-2 pt-0.5">
                          <span
                            className={`text-xs font-bold ${
                              konflikGanda
                                ? 'text-[#F28B8B]'
                                : 'text-[#F3EFEA]'
                            }`}
                          >
                            {kodeBooth}
                          </span>
                        </div>

                        <div className="col-span-3 pt-0.5 text-xs text-[#B8B1A6]">
                          {item.category}
                        </div>

                        <div className="col-span-2 pt-0.5 text-right text-xs text-[#9D968C]">
                          {formatTanggalPendek(item.created_at)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {tabAktif === 'pending' && daftarKonflikGanda.length > 0 && (
                <div className="px-5 py-3.5 border-t border-[#262422] bg-[#171614] space-y-1">
                  {daftarKonflikGanda.map((konflik) => (
                    <p
                      key={konflik.code}
                      className="text-xs text-[#D49A9A] flex items-center gap-2"
                    >
                      <span className="text-[#E05252]">⚠</span>
                      <span>
                        {konflik.code} diajukan {konflik.items.length} tenant.
                        Menyetujui salah satu akan menolak yang lain secara
                        otomatis.
                      </span>
                    </p>
                  ))}
                </div>
              )}
            </div>

            {/* Kolom Kanan: Panel Detail Pengajuan */}
            <div className="lg:col-span-5 bg-[#191816] rounded-2xl border border-[#2B2927] p-6">
              {!itemTerpilih ? (
                <div className="py-16 text-center text-xs text-[#9D968C]">
                  Pilih salah satu pengajuan di sebelah kiri untuk melihat detail
                  usaha dan proposalnya.
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-2xl font-extrabold text-[#F7F4EF] tracking-tight">
                        {itemTerpilih.business_name}
                      </h2>
                      <p className="text-xs text-[#9D968C] mt-1">
                        {itemTerpilih.owner_name} · {itemTerpilih.owner_phone}
                      </p>
                    </div>

                    {kategoriTerpilih === 'pending' && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#222634] border border-[#323A52] text-[#A9BCE8] text-[11px] font-semibold shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#6E92E8]" />
                        Menunggu Review
                      </span>
                    )}
                    {kategoriTerpilih === 'approved' && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#192D24] border border-[#294D3D] text-[#8CE0B5] text-[11px] font-semibold shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#52C48A]" />
                        Disetujui
                      </span>
                    )}
                    {kategoriTerpilih === 'rejected' && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#331B1C] border border-[#592B2D] text-[#F28B8B] text-[11px] font-semibold shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#E05252]" />
                        Ditolak
                      </span>
                    )}
                    {kategoriTerpilih === 'ended' && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#242320] border border-[#383632] text-[11px] font-semibold text-[#BDB7AC] shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#8C857B]" />
                        {STATUS_PENGAJUAN[itemTerpilih.status]?.label ||
                          itemTerpilih.status}
                      </span>
                    )}
                  </div>

                  {/* Kartu Booth + Harga Terkunci */}
                  <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#131312] border border-[#262422]">
                    <div className="w-12 h-11 rounded-xl bg-[#1A2F26] border border-[#346E54] flex flex-col items-center justify-center shrink-0">
                      <span className="text-xs font-extrabold text-[#E8F5EE] leading-none">
                        {kodeBoothTerpilih}
                      </span>
                      <span className="text-[10px] text-[#8BC4A8] mt-1 leading-none">
                        {lebarBoothM}×{panjangBoothM} m
                      </span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#F3EFEA]">
                        Booth {kodeBoothTerpilih} ·{' '}
                        {formatRupiah(itemTerpilih.locked_price)}
                      </p>
                      <p className="text-[11px] text-[#8C857B] mt-0.5">
                        Harga dikunci saat pengajuan dikirim
                      </p>
                    </div>
                  </div>

                  {/* Deskripsi Usaha */}
                  <p className="text-xs text-[#D6D0C7] leading-relaxed">
                    {itemTerpilih.description}
                  </p>

                  {/* Kartu File Proposal */}
                  <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#151413] border border-[#282623]">
                    <div className="w-12 h-14 rounded-lg bg-[#23211E] border border-[#34312D] flex flex-col justify-center px-2.5 gap-1.5 shrink-0">
                      <span className="h-0.5 w-full bg-[#5C574F] rounded" />
                      <span className="h-0.5 w-full bg-[#5C574F] rounded" />
                      <span className="h-0.5 w-4/5 bg-[#5C574F] rounded" />
                      <span className="h-0.5 w-3/5 bg-[#5C574F] rounded" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#F3EFEA] truncate">
                        {namaFileProposal}
                      </p>
                      <p className="text-[11px] text-[#8C857B] mt-0.5">
                        {itemTerpilih.proposal_size_label || 'Dokumen PDF'} ·
                        privat
                      </p>
                      <button
                        type="button"
                        onClick={() => handleBukaProposal(itemTerpilih)}
                        disabled={sedangBukaProposal || !pathProposalTerpilih}
                        className="inline-flex items-center gap-1.5 mt-2 text-xs font-semibold text-[#E5D5BC] hover:underline disabled:opacity-40"
                      >
                        <svg
                          className="w-3.5 h-3.5"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                        <span>
                          {sedangBukaProposal
                            ? 'Membuka...'
                            : 'Buka proposal'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Kartu Riwayat Tenant */}
                  <div className="p-4 rounded-2xl bg-[#162921] border border-[#264739] space-y-1">
                    <p className="text-xs font-bold text-[#95E0BA]">
                      Riwayat tenant
                    </p>
                    {itemTerpilih.riwayat_tenant?.length > 0 ? (
                      <p className="text-[11px] text-[#82C9A5] leading-relaxed">
                        {itemTerpilih.riwayat_tenant.length} reservasi terkonfirmasi (
                        {itemTerpilih.riwayat_tenant[0].eventName}).{' '}
                        {itemTerpilih.riwayat_tenant[0].note ||
                          'Belum dievaluasi.'}
                      </p>
                    ) : (
                      <p className="text-[11px] text-[#82C9A5] leading-relaxed">
                        Belum ada riwayat di acara yang kamu kelola.
                      </p>
                    )}
                  </div>

                  {/* Banner Informasi Persetujuan / Penundaan Draf */}
                  {kategoriTerpilih === 'pending' &&
                    (!isPublished ? (
                      <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-[#1C212E] border border-[#2C354A] text-[11px] text-[#A8B8DC] leading-relaxed">
                        <span className="text-xs shrink-0">⚠</span>
                        <span>
                          {isDraft
                            ? 'Keputusan ditunda sampai acara terbit lagi.'
                            : 'Acara sudah tidak Terbit, jadi pengajuan ini tidak bisa diputuskan lagi.'}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#1C212E] border border-[#2C354A] text-[11px] text-[#A8B8DC] leading-relaxed">
                        <span className="text-xs mt-0.5">⚠</span>
                        <span>
                          Persetujuan pertama akan mengunci denah. Harga sudah
                          terkunci sejak terbit.
                        </span>
                      </div>
                    ))}

                  {/* Alasan Penolakan (jika tab Ditolak) */}
                  {kategoriTerpilih === 'rejected' &&
                    (itemTerpilih.rejected_reason || itemTerpilih.rejection_reason) && (
                      <div className="p-3.5 rounded-2xl bg-[#2A1818] border border-[#522828] text-[11px] text-[#E6A1A1] leading-relaxed">
                        <span className="font-bold block mb-0.5">
                          Alasan penolakan:
                        </span>
                        {itemTerpilih.rejected_reason || itemTerpilih.rejection_reason}
                      </div>
                    )}

                  {/* Tombol Aksi Setujui / Tolak */}
                  {kategoriTerpilih === 'pending' && bolehKelola && (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setModalSetujui(true)}
                        disabled={sedangProses || !isPublished}
                        className="py-3 px-4 rounded-xl bg-[#A3D9BE] text-[#14261D] text-xs font-bold hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed transition"
                      >
                        {sedangProses ? 'Memproses...' : 'Setujui'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!isPublished) return;
                          const presetAwal =
                            presetAlasanTolak[0] || PRESET_ALASAN_TOLAK_DASAR[0];
                          setPresetAlasan(presetAwal.label);
                          setAlasanTolak(presetAwal.template);
                          setModalTolak(true);
                        }}
                        disabled={sedangProses || !isPublished}
                        className="py-3 px-4 rounded-xl bg-[#381E1F] border border-[#542B2D] text-[#F2A7A7] text-xs font-bold hover:bg-[#452425] disabled:opacity-35 disabled:cursor-not-allowed transition"
                      >
                        Tolak dengan alasan
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* MODAL KONFIRMASI TOLAK PROPOSAL                                   */}
        {/* ================================================================= */}
        {modalTolak && itemTerpilih && isPublished && (
          <BingkaiDialog
            idJudul="judul-tolak"
            onTutup={tutupModalTolak}
            terkunci={sedangProses}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4"
          >
            <form
              onSubmit={handleTolak}
              className="bg-[#1D1B18] border border-[#332F2A] rounded-3xl max-w-md w-full p-6 md:p-7 space-y-5 text-[#F3EFEA] shadow-[0_24px_60px_rgba(0,0,0,0.7)]"
            >
              <div className="w-10 h-10 rounded-full bg-[#361D1E] border border-[#592B2D] flex items-center justify-center text-[#F26B6B]">
                <svg
                  className="w-4 h-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                >
                  <line x1="18" y1="6" x2="6" y2="18" strokeLinecap="round" />
                  <line x1="6" y1="6" x2="18" y2="18" strokeLinecap="round" />
                </svg>
              </div>

              <div className="space-y-2">
                <h3
                  id="judul-tolak"
                  className="text-2xl font-extrabold text-[#F7F4EF] tracking-tight leading-snug"
                >
                  Tolak proposal {itemTerpilih.business_name}?
                </h3>
                <p className="text-xs text-[#9D968C] leading-relaxed">
                  Alasan tampil di halaman Pengajuan Saya milik tenant. Booth {kodeBoothTerpilih} tetap{' '}
                  <span className="font-bold text-[#F3EFEA]">Tersedia</span>{' '}
                  untuk tenant lain.
                </p>
              </div>

              <div className="space-y-3">
                <label
                  htmlFor="alasan-tolak"
                  className="block text-xs font-bold text-[#EAE5DC]"
                >
                  Alasan penolakan
                </label>

                <div className="flex flex-wrap gap-2">
                  {presetAlasanTolak.map((preset) => {
                    const aktif = presetAlasan === preset.label;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setPresetAlasan(preset.label);
                          setAlasanTolak(preset.template);
                        }}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                          aktif
                            ? 'bg-[#E5D5BC] text-[#171614]'
                            : 'bg-[#141312] border border-[#2C2A26] text-[#B8B1A6] hover:border-[#4A4640] hover:text-[#F3EFEA]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <textarea
                  id="alasan-tolak"
                  rows={3}
                  required
                  placeholder="Tulis alasan penolakan yang jelas untuk tenant..."
                  value={alasanTolak}
                  onChange={(e) => setAlasanTolak(e.target.value)}
                  className="w-full px-3.5 py-3 rounded-xl bg-[#141312] border border-[#8E8577] text-xs text-[#F3EFEA] leading-relaxed focus:outline-none focus:border-[#E5D5BC]"
                />

                <p className="text-[11px] text-[#8C857B]">
                  Pengajuan lain untuk booth ini tidak terpengaruh.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={sedangProses}
                  onClick={tutupModalTolak}
                  className="py-2.5 px-4 rounded-xl bg-[#272420] border border-[#38342E] text-xs font-bold text-[#E8E3DA] hover:bg-[#312D28] transition disabled:opacity-40"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={sedangProses || !alasanTolak.trim()}
                  className="py-2.5 px-4 rounded-xl bg-[#EF5350] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-40 transition"
                >
                  {sedangProses ? 'Menolak...' : 'Tolak proposal'}
                </button>
              </div>
            </form>
          </BingkaiDialog>
        )}

        {modalSetujui && itemTerpilih && (
          <DialogKonfirmasi
            judul={`Setujui ${itemTerpilih.business_name}?`}
            isi={
              <>
                {jumlahPesaing > 0 && (
                  <p className="font-semibold text-[#F0C878]">
                    {jumlahPesaing} pengajuan lain untuk booth{' '}
                    {kodeBoothTerpilih} akan otomatis ditolak.
                  </p>
                )}
                <p>
                  Tenant diminta membayar{' '}
                  {formatRupiah(itemTerpilih.locked_price)} untuk booth{' '}
                  {kodeBoothTerpilih}{' '}
                  {itemTerpilih.is_reopened_slot
                    ? 'dalam 2 × 24 jam, atau sampai H-1 pukul 23.59 bila itu lebih dulu.'
                    : 'dalam 2 × 24 jam.'}
                </p>
                {persetujuanPertama && (
                  <p>
                    Ini persetujuan pertama, jadi denah akan terkunci dan acara
                    tidak bisa dikembalikan ke Draf.
                  </p>
                )}
              </>
            }
            labelKonfirmasi="Setujui"
            memproses={sedangProses}
            onBatal={() => setModalSetujui(false)}
            onKonfirmasi={handleSetujui}
          />
        )}
      </div>
      <PopupGalat pesan={pesan} onTutup={() => setPesan(null)} />
    </KetuaLayout>
  );
}