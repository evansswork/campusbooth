import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';
import { BUCKET } from '@/lib/storage';

function formatRupiah(nilai) {
  return new Intl.NumberFormat('id-ID').format(Number(nilai) || 0);
}

function formatWaktuPendek(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '-';
  const tgl = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  const jam = d
    .toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    .replace(':', '.');
  return `${tgl}, ${jam}`;
}

function formatWaktuLengkapWIB(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '-';
  const tgl = d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const jam = d
    .toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    .replace(':', '.');
  return `${tgl} · ${jam} WIB`;
}

function kategorikanPembayaran(item) {
  const s = String(item.status || '').toLowerCase();
  const payStatus = String(item.payment_status || '').toLowerCase();

  if (
    ['waiting_refund', 'refund_pending', 'refunded'].includes(s) ||
    ['waiting_refund', 'refunded'].includes(payStatus)
  ) {
    return 'refund';
  }

  if (
    ['paid', 'confirmed', 'completed'].includes(s) ||
    ['verified', 'paid'].includes(payStatus)
  ) {
    return 'verified';
  }

  if (
    ['payment_submitted', 'verifying', 'under_verification'].includes(s) ||
    ['submitted', 'verifying', 'pending_verification'].includes(payStatus) ||
    Boolean(item.payment_proof_path || item.proof_path)
  ) {
    return 'verifying';
  }

  if (['approved', 'accepted', 'waiting_payment'].includes(s)) {
    const deadline = item.payment_deadline ? new Date(item.payment_deadline) : null;
    if (deadline && !Number.isNaN(deadline.getTime()) && deadline.getTime() < Date.now()) {
      return 'overdue';
    }
    return 'waiting_proof';
  }

  return null;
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

  // Ambil daftar panitia yang memiliki izin verifikasi pembayaran
  const { data: anggotaVerifikator } = await supabase
    .from('event_members')
    .select('user_id, role, can_verify_payment, profiles(full_name)')
    .eq('event_id', acara.id)
    .eq('can_verify_payment', true);

  const namaPanitiaVerifikasi = (anggotaVerifikator || [])
    .filter((a) => a.role !== 'ketua' && a.profiles?.full_name)
    .map((a) => a.profiles.full_name.split(' ')[0]);

  // Ambil data pengajuan yang masuk alur pembayaran
  const { data: daftarPengajuan } = await supabase
    .from('applications')
    .select(
      `
      *,
      booths (
        id,
        code,
        price,
        status
      )
    `
    )
    .eq('event_id', acara.id)
    .order('updated_at', { ascending: false });

  const itemPembayaran = (daftarPengajuan || [])
    .map((p) => {
      const kategori = kategorikanPembayaran(p);
      if (!kategori) return null;
      return {
        ...p,
        kategori_bayar: kategori,
        business_name:
          p.business_name || p.brand_name || p.title || 'Tenant',
        locked_price:
          p.locked_price ?? p.price ?? p.booths?.price ?? 0,
      };
    })
    .filter(Boolean);

  return {
    props: {
      acara,
      acaraSaya: acaraSaya || [],
      member,
      profil: profil || { full_name: 'Ketua', email: claims.email || '' },
      namaPanitiaVerifikasi,
      pembayaranAwal: itemPembayaran,
    },
  };
}

export default function PembayaranPage({
  acara,
  acaraSaya,
  member,
  profil,
  namaPanitiaVerifikasi = [],
  pembayaranAwal = [],
}) {
  const router = useRouter();
  const [daftar, setDaftar] = useState(pembayaranAwal);
  const [tabAktif, setTabAktif] = useState('verifying');
  const [selectedId, setSelectedId] = useState(() => {
    const pertama = pembayaranAwal.find((p) => p.kategori_bayar === 'verifying');
    return pertama?.id || pembayaranAwal[0]?.id || null;
  });

  // Checklist kecocokan bukti transfer
  const [cekNominal, setCekNominal] = useState(true);
  const [cekRekening, setCekRekening] = useState(true);
  const [cekTenggat, setCekTenggat] = useState(true);

  // Form Minta Unggah Ulang
  const [alasanUlang, setAlasanUlang] = useState('');
  const [tenggatUlangJam, setTenggatUlangJam] = useState('24');

  // Signed URL bukti bayar & refund
  const [signedProofUrl, setSignedProofUrl] = useState(null);
  const [sedangProses, setSedangProses] = useState(false);
  const [pesan, setPesan] = useState(null);

  const bolehVerifikasi =
    member?.role === 'ketua' || Boolean(member?.can_verify_payment);

  const hitunganTab = useMemo(() => {
    const res = {
      verifying: 0,
      waiting_proof: 0,
      overdue: 0,
      verified: 0,
      refund: 0,
    };
    daftar.forEach((item) => {
      const kat = item.kategori_bayar || kategorikanPembayaran(item);
      if (kat && res[kat] !== undefined) res[kat] += 1;
    });
    return res;
  }, [daftar]);

  const daftarTersaring = useMemo(() => {
    return daftar.filter(
      (item) => (item.kategori_bayar || kategorikanPembayaran(item)) === tabAktif
    );
  }, [daftar, tabAktif]);

  const daftarLewatTenggat = useMemo(() => {
    return daftar.filter(
      (item) => (item.kategori_bayar || kategorikanPembayaran(item)) === 'overdue'
    );
  }, [daftar]);

  const itemTerpilih =
    daftarTersaring.find((i) => i.id === selectedId) ||
    daftarTersaring[0] ||
    null;

  // Muat signed URL dari bucket bukti-bayar setiap kali item terpilih berubah
  useEffect(() => {
    let aktif = true;
    setSignedProofUrl(null);
    setCekNominal(true);
    setCekRekening(true);
    setCekTenggat(true);
    setAlasanUlang('');

    const pathBukti =
      itemTerpilih?.payment_proof_path || itemTerpilih?.proof_path;
    if (!pathBukti) return;

    async function ambilSignedUrl() {
      try {
        const supabase = createClient();
        const { data } = await supabase.storage
          .from(BUCKET.BUKTI_BAYAR)
          .createSignedUrl(pathBukti, 60 * 20);
        if (aktif && data?.signedUrl) {
          setSignedProofUrl(data.signedUrl);
        }
      } catch {
        // abaikan jika file belum tersedia
      }
    }

    ambilSignedUrl();
    return () => {
      aktif = false;
    };
  }, [itemTerpilih?.id, itemTerpilih?.payment_proof_path, itemTerpilih?.proof_path]);

  function gantiTab(tabBaru) {
    setTabAktif(tabBaru);
    setPesan(null);
    const kandidat = daftar.find(
      (i) => (i.kategori_bayar || kategorikanPembayaran(i)) === tabBaru
    );
    setSelectedId(kandidat?.id || null);
  }

  async function handleVerifikasiPembayaran() {
    if (!itemTerpilih || !bolehVerifikasi) return;
    setSedangProses(true);
    setPesan(null);

    try {
      const supabase = createClient();

      // Panggil RPC verify_payment jika tersedia di backend
      const { error: rpcErr } = await supabase.rpc('verify_payment', {
        p_application_id: itemTerpilih.id,
        p_action: 'verify',
        p_reason: null,
        p_reupload_hours: null,
      });

      if (rpcErr) {
        const { error: updErr } = await supabase
          .from('applications')
          .update({
            status: 'paid',
            payment_status: 'verified',
            payment_verified_at: new Date().toISOString(),
          })
          .eq('id', itemTerpilih.id);

        if (updErr) throw updErr;

        if (itemTerpilih.booth_id) {
          await supabase
            .from('booths')
            .update({ status: 'occupied' })
            .eq('id', itemTerpilih.booth_id);
        }
      }

      const daftarBaru = daftar.map((item) =>
        item.id === itemTerpilih.id
          ? {
              ...item,
              status: 'paid',
              payment_status: 'verified',
              kategori_bayar: 'verified',
            }
          : item
      );

      setDaftar(daftarBaru);
      const sisa = daftarBaru.filter((i) => i.kategori_bayar === tabAktif);
      setSelectedId(sisa[0]?.id || null);
      setPesan({
        jenis: 'sukses',
        teks: `Pembayaran ${itemTerpilih.business_name} terverifikasi. Booth ${
          itemTerpilih.booths?.code || ''
        } kini berstatus Terisi.`,
      });
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal memverifikasi pembayaran.',
      });
    } finally {
      setSedangProses(false);
    }
  }

  async function handleMintaUnggahUlang(e) {
    e.preventDefault();
    if (!itemTerpilih || !bolehVerifikasi) return;
    if (!alasanUlang.trim()) return;

    setSedangProses(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const jam = Number(tenggatUlangJam) || 24;
      const tenggatBaru = new Date(
        Date.now() + jam * 60 * 60 * 1000
      ).toISOString();

      const { error: rpcErr } = await supabase.rpc('verify_payment', {
        p_application_id: itemTerpilih.id,
        p_action: 'request_reupload',
        p_reason: alasanUlang.trim(),
        p_reupload_hours: jam,
      });

      if (rpcErr) {
        const { error: updErr } = await supabase
          .from('applications')
          .update({
            status: 'approved',
            payment_status: 'reupload_requested',
            payment_rejection_reason: alasanUlang.trim(),
            payment_deadline: tenggatBaru,
            payment_proof_path: null,
          })
          .eq('id', itemTerpilih.id);

        if (updErr) throw updErr;
      }

      const daftarBaru = daftar.map((item) =>
        item.id === itemTerpilih.id
          ? {
              ...item,
              status: 'approved',
              payment_status: 'reupload_requested',
              payment_rejection_reason: alasanUlang.trim(),
              payment_deadline: tenggatBaru,
              payment_proof_path: null,
              kategori_bayar: 'waiting_proof',
            }
          : item
      );

      setDaftar(daftarBaru);
      setAlasanUlang('');
      const sisa = daftarBaru.filter((i) => i.kategori_bayar === tabAktif);
      setSelectedId(sisa[0]?.id || null);
      setPesan({
        jenis: 'sukses',
        teks: `Permintaan unggah ulang dikirim ke ${itemTerpilih.business_name}.`,
      });
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal meminta unggah ulang bukti.',
      });
    } finally {
      setSedangProses(false);
    }
  }

  async function handleBatalkanReservasiOverdue(itemOverdue) {
    if (!itemOverdue || !bolehVerifikasi) return;
    setSedangProses(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('applications')
        .update({
          status: 'cancelled',
          rejection_reason: 'Melewati tenggat waktu unggah bukti pembayaran.',
        })
        .eq('id', itemOverdue.id);

      if (error) throw error;

      if (itemOverdue.booth_id) {
        await supabase
          .from('booths')
          .update({ status: 'available' })
          .eq('id', itemOverdue.booth_id);
      }

      setDaftar((prev) => prev.filter((p) => p.id !== itemOverdue.id));
      setPesan({
        jenis: 'sukses',
        teks: `Reservasi ${itemOverdue.business_name} dibatalkan. Booth ${
          itemOverdue.booths?.code || ''
        } kembali Tersedia.`,
      });
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal membatalkan reservasi.',
      });
    } finally {
      setSedangProses(false);
    }
  }

  async function handleSelesaikanRefund(e) {
    e.preventDefault();
    const fileInput = e.target.elements?.buktiRefund;
    const file = fileInput?.files?.[0];
    if (!itemTerpilih || !file || !bolehVerifikasi) return;

    setSedangProses(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const ext = file.name.split('.').pop() || 'jpg';
      const pathRefund = `${acara.id}/${itemTerpilih.id}-refund-${Date.now()}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from(BUCKET.BUKTI_REFUND)
        .upload(pathRefund, file, { upsert: true });

      if (upErr) throw upErr;

      const { error: updErr } = await supabase
        .from('applications')
        .update({
          status: 'refunded',
          payment_status: 'refunded',
          refund_proof_path: pathRefund,
          refunded_at: new Date().toISOString(),
        })
        .eq('id', itemTerpilih.id);

      if (updErr) throw updErr;

      setDaftar((prev) =>
        prev.map((item) =>
          item.id === itemTerpilih.id
            ? { ...item, status: 'refunded', payment_status: 'refunded' }
            : item
        )
      );
      setPesan({
        jenis: 'sukses',
        teks: `Bukti refund untuk ${itemTerpilih.business_name} berhasil diunggah.`,
      });
      router.replace(router.asPath);
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal mengunggah bukti refund.',
      });
    } finally {
      setSedangProses(false);
    }
  }

  const kodeBoothTerpilih =
    itemTerpilih?.booths?.code || itemTerpilih?.booth_code || '-';
  const pathBuktiTerpilih =
    itemTerpilih?.payment_proof_path || itemTerpilih?.proof_path || '';
  const namaFileBukti = pathBuktiTerpilih
    ? String(pathBuktiTerpilih).split('/').pop()
    : `bukti-${kodeBoothTerpilih}.jpg`;

  const kategoriTerpilih = itemTerpilih
    ? itemTerpilih.kategori_bayar || kategorikanPembayaran(itemTerpilih)
    : null;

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
        <div className="max-w-[1320px] mx-auto space-y-6">
          {/* Header Halaman */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-3 text-[11px] font-semibold tracking-[0.12em] uppercase text-[#9D968C]">
              <span>
                {member?.role === 'ketua' ? 'KETUA ACARA' : 'PANITIA ACARA'} ·{' '}
                {acara.name}
              </span>
              <span className="w-8 h-px bg-[#3A3733]" />
            </div>
            <h1 className="text-[32px] font-extrabold tracking-tight text-[#F7F4EF] leading-none">
              Pembayaran
            </h1>
            <p className="text-xs text-[#8E877D] pt-1">
              {namaPanitiaVerifikasi.length > 0
                ? `Kamu dan panitia berizin verifikasi (${namaPanitiaVerifikasi.join(
                    ', '
                  )}) bisa memeriksa bukti.`
                : 'Kamu dan panitia berizin verifikasi bisa memeriksa bukti pembayaran.'}
            </p>
          </div>

          {/* 5 Tab Filter Garis Bawah */}
          <div className="flex flex-wrap items-center gap-6 border-b border-[#262422] text-xs">
            {[
              { id: 'verifying', label: `Perlu verifikasi (${hitunganTab.verifying})` },
              { id: 'waiting_proof', label: `Menunggu bukti (${hitunganTab.waiting_proof})` },
              { id: 'overdue', label: `Lewat tenggat (${hitunganTab.overdue})` },
              { id: 'verified', label: `Terverifikasi (${hitunganTab.verified})` },
              { id: 'refund', label: `Refund (${hitunganTab.refund})` },
            ].map((tab) => {
              const aktif = tabAktif === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => gantiTab(tab.id)}
                  className={`pb-3 -mb-px font-semibold transition border-b-2 ${
                    aktif
                      ? 'border-[#E5D5BC] text-[#F7F4EF]'
                      : 'border-transparent text-[#8C857B] hover:text-[#D6D0C7]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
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

          {/* Grid Utama 2 Kolom (Daftar Kiri 5 Kolom + Detail Kanan 7 Kolom) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* KOLOM KIRI: Daftar Kartu Pembayaran */}
            <div className="lg:col-span-5 space-y-3.5">
              {daftarTersaring.length === 0 ? (
                <div className="bg-[#191816] rounded-2xl border border-[#2B2927] p-8 text-center text-xs text-[#7D766D]">
                  Belum ada data transaksi pada kategori ini.
                </div>
              ) : (
                daftarTersaring.map((item) => {
                  const terpilih = itemTerpilih?.id === item.id;
                  const kodeBooth =
                    item.booths?.code || item.booth_code || '-';
                  const waktuUnggah = formatWaktuPendek(
                    item.payment_uploaded_at || item.updated_at
                  );
                  const waktuTenggat = formatWaktuPendek(item.payment_deadline);

                  const tepatWaktu =
                    !item.payment_deadline ||
                    new Date(item.payment_uploaded_at || item.updated_at) <=
                      new Date(item.payment_deadline);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full text-left p-5 rounded-2xl border transition ${
                        terpilih
                          ? 'bg-[#1D1C19] border-[#E5D5BC]'
                          : 'bg-[#181715] border-[#2A2825] hover:border-[#3E3B36]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-base font-bold text-[#F5F2EC]">
                            {item.business_name}
                          </p>
                          <p className="text-xs text-[#B8B1A6] mt-0.5">
                            {kodeBooth} · Rp{formatRupiah(item.locked_price)}
                          </p>
                        </div>

                        {kategoriTerpilih === 'verifying' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#222634] border border-[#323A52] text-[#A9BCE8] text-[11px] font-semibold shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#6E92E8]" />
                            Sedang Diverifikasi
                          </span>
                        )}
                        {kategoriTerpilih === 'verified' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#192D24] border border-[#294D3D] text-[#8CE0B5] text-[11px] font-semibold shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#52C48A]" />
                            Terverifikasi
                          </span>
                        )}
                        {kategoriTerpilih === 'waiting_proof' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#2A2418] border border-[#4A3E24] text-[#E5C98B] text-[11px] font-semibold shrink-0">
                            Menunggu Bukti
                          </span>
                        )}
                        {kategoriTerpilih === 'refund' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#331B1C] border border-[#592B2D] text-[#F28B8B] text-[11px] font-semibold shrink-0">
                            {String(item.status).toLowerCase() === 'refunded'
                              ? 'Sudah Refund'
                              : 'Menunggu Refund'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 mt-3 text-[11px] text-[#8C857B]">
                        <span
                          className={
                            tepatWaktu ? 'text-[#52C48A]' : 'text-[#E05252]'
                          }
                        >
                          🕒
                        </span>
                        <span>
                          {kategoriTerpilih === 'waiting_proof' ||
                          kategoriTerpilih === 'overdue'
                            ? `Tenggat unggah bukti: ${waktuTenggat}`
                            : `Diunggah ${waktuUnggah}${
                                item.payment_deadline
                                  ? ` · tenggat ${waktuTenggat}`
                                  : ''
                              } · ${tepatWaktu ? 'tepat waktu' : 'terlambat'}`}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}

              {/* Kartu Peringatan Merah untuk Reservasi Lewat Tenggat */}
              {tabAktif === 'verifying' &&
                daftarLewatTenggat.map((overdue) => {
                  const kode =
                    overdue.booths?.code || overdue.booth_code || '-';
                  return (
                    <div
                      key={`overdue-${overdue.id}`}
                      className="p-5 rounded-2xl bg-[#2B1718] border border-[#59292B] space-y-2.5"
                    >
                      <p className="text-xs font-bold text-[#F28B8B] flex items-center gap-2">
                        <span>⚠</span>
                        <span>
                          {overdue.business_name} · {kode} lewat tenggat
                        </span>
                      </p>
                      <p className="text-[11px] text-[#DF9E9E] leading-relaxed">
                        Tidak ada bukti sejak tenggat{' '}
                        {formatWaktuPendek(overdue.payment_deadline)}. Batalkan
                        reservasi agar {kode} kembali Tersedia.
                      </p>
                      {bolehVerifikasi && (
                        <button
                          type="button"
                          onClick={() => handleBatalkanReservasiOverdue(overdue)}
                          disabled={sedangProses}
                          className="pt-1 text-xs font-bold text-[#F5B0B0] hover:underline disabled:opacity-50"
                        >
                          Batalkan reservasi {kode}
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>

            {/* KOLOM KANAN: Panel Detail Verifikasi */}
            <div className="lg:col-span-7 bg-[#191816] rounded-2xl border border-[#2B2927] p-6">
              {!itemTerpilih ? (
                <div className="py-16 text-center text-xs text-[#7D766D]">
                  Pilih salah satu item pembayaran di sebelah kiri untuk
                  memeriksa detail transfer.
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Judul Tenant & Booth */}
                  <div>
                    <h2 className="text-xl font-extrabold text-[#F7F4EF]">
                      {itemTerpilih.business_name} · Booth {kodeBoothTerpilih}
                    </h2>
                    <p className="text-xs text-[#8C857B] mt-1">
                      Tagihan Rp{formatRupiah(itemTerpilih.locked_price)}
                      {itemTerpilih.reviewed_at
                        ? ` · disetujui ${formatWaktuPendek(
                            itemTerpilih.reviewed_at
                          )}`
                        : ''}
                    </p>
                  </div>

                  {/* Bagian Bukti Transfer (Kiri: Kartu Struk, Kanan: Checklist Cocokkan) */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
                    {/* Kartu Struk Transfer */}
                    <div className="sm:col-span-6 rounded-2xl bg-[#131312] border border-[#282623] p-5 text-center space-y-3">
                      {signedProofUrl ? (
                        <a
                          href={signedProofUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block group"
                        >
                          <img
                            src={signedProofUrl}
                            alt={`Bukti bayar ${itemTerpilih.business_name}`}
                            className="w-full max-h-44 object-cover rounded-xl border border-[#2E2C29] mb-3 group-hover:opacity-90 transition"
                          />
                        </a>
                      ) : (
                        <div className="w-10 h-10 mx-auto rounded-full bg-[#9FD9BC] text-[#14261D] flex items-center justify-center font-bold text-base">
                          ✓
                        </div>
                      )}

                      <div>
                        <p className="text-xs text-[#9D968C]">
                          {pathBuktiTerpilih
                            ? 'Transfer berhasil'
                            : 'Menunggu bukti transfer'}
                        </p>
                        <p className="text-2xl font-extrabold text-[#F7F4EF] mt-1">
                          Rp{formatRupiah(itemTerpilih.locked_price)}
                        </p>
                      </div>

                      <div className="text-[11px] text-[#8C857B] space-y-1 pt-1">
                        <p>
                          ke{' '}
                          {acara.bank_account_name ||
                            acara.account_holder ||
                            `Panitia ${acara.name}`}
                        </p>
                        <p>
                          {acara.bank_name || 'Bank'}{' '}
                          {acara.bank_account_number ||
                            acara.account_number ||
                            '-'}
                        </p>
                        <p>
                          {formatWaktuLengkapWIB(
                            itemTerpilih.payment_uploaded_at ||
                              itemTerpilih.updated_at
                          )}
                        </p>
                        <p>
                          Berita:{' '}
                          {itemTerpilih.transfer_note ||
                            `CB-${kodeBoothTerpilih}-${String(
                              itemTerpilih.business_name
                            )
                              .replace(/\s+/g, '')
                              .slice(0, 10)}`}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-[#22201E] text-[11px] text-[#7D766D]">
                        {signedProofUrl ? (
                          <a
                            href={signedProofUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#E5D5BC] hover:underline"
                          >
                            {namaFileBukti} (buka penuh)
                          </a>
                        ) : (
                          <span>{namaFileBukti}</span>
                        )}
                      </div>
                    </div>

                    {/* Panel Checklist Cocokkan + Info */}
                    <div className="sm:col-span-6 space-y-4">
                      <p className="text-xs font-bold text-[#F5F2EC]">
                        Cocokkan
                      </p>

                      <div className="space-y-3 text-xs text-[#E5E0D8]">
                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cekNominal}
                            onChange={(e) => setCekNominal(e.target.checked)}
                            className="w-4 h-4 rounded accent-[#A3D9BE]"
                          />
                          <span>Nominal sama dengan tagihan</span>
                        </label>

                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cekRekening}
                            onChange={(e) => setCekRekening(e.target.checked)}
                            className="w-4 h-4 rounded accent-[#A3D9BE]"
                          />
                          <span>Rekening tujuan benar</span>
                        </label>

                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cekTenggat}
                            onChange={(e) => setCekTenggat(e.target.checked)}
                            className="w-4 h-4 rounded accent-[#A3D9BE]"
                          />
                          <span>Diunggah sebelum tenggat</span>
                        </label>
                      </div>

                      <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#1C212E] border border-[#2C354A] text-[11px] text-[#A8B8DC] leading-relaxed">
                        <span className="mt-0.5">✉</span>
                        <span>
                          Setelah diverifikasi, {kodeBoothTerpilih} menjadi
                          Terisi dan surat PDF otomatis dikirim ke email tenant.
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Aksi Verifikasi & Minta Unggah Ulang (Tab Perlu Verifikasi) */}
                  {kategoriTerpilih === 'verifying' && bolehVerifikasi && (
                    <>
                      <button
                        type="button"
                        onClick={handleVerifikasiPembayaran}
                        disabled={
                          sedangProses ||
                          !cekNominal ||
                          !cekRekening ||
                          !cekTenggat
                        }
                        className="w-full py-3.5 px-4 rounded-xl bg-[#A3D9BE] text-[#14261D] text-xs font-bold hover:opacity-90 disabled:opacity-40 transition"
                      >
                        {sedangProses
                          ? 'Memverifikasi...'
                          : 'Verifikasi pembayaran'}
                      </button>

                      {/* Form Ada Yang Tidak Cocok */}
                      <form
                        onSubmit={handleMintaUnggahUlang}
                        className="pt-4 border-t border-[#262422] space-y-3"
                      >
                        <p className="text-xs font-bold text-[#F5F2EC]">
                          Ada yang tidak cocok?
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                          <div className="sm:col-span-8">
                            <label className="block text-[11px] font-medium text-[#9D968C] mb-1.5">
                              Alasan
                            </label>
                            <input
                              type="text"
                              value={alasanUlang}
                              onChange={(e) => setAlasanUlang(e.target.value)}
                              placeholder="Contoh: nominal kurang Rp50.000"
                              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1C1B19] border border-[#2B2926] text-xs text-[#E8E3DA] placeholder-[#6B655D] focus:outline-none focus:border-[#E5D5BC]"
                            />
                          </div>

                          <div className="sm:col-span-4">
                            <label className="block text-[11px] font-medium text-[#9D968C] mb-1.5">
                              Tenggat unggah ulang
                            </label>
                            <select
                              value={tenggatUlangJam}
                              onChange={(e) =>
                                setTenggatUlangJam(e.target.value)
                              }
                              className="w-full px-3 py-2.5 rounded-xl bg-[#1C1B19] border border-[#2B2926] text-xs text-[#E8E3DA] focus:outline-none focus:border-[#E5D5BC]"
                            >
                              <option value="12">12 jam</option>
                              <option value="24">1 × 24 jam</option>
                              <option value="48">2 × 24 jam</option>
                            </select>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={sedangProses || !alasanUlang.trim()}
                          className="px-4 py-2.5 rounded-xl bg-[#24221F] border border-[#34312D] text-xs font-semibold text-[#D6D0C7] hover:text-[#F7F4EF] disabled:opacity-40 transition"
                        >
                          Minta unggah ulang
                        </button>
                      </form>
                    </>
                  )}

                  {/* Form Unggah Bukti Refund (Tab Refund) */}
                  {kategoriTerpilih === 'refund' &&
                    String(itemTerpilih.status).toLowerCase() !== 'refunded' &&
                    bolehVerifikasi && (
                      <form
                        onSubmit={handleSelesaikanRefund}
                        className="pt-4 border-t border-[#262422] space-y-3"
                      >
                        <p className="text-xs font-bold text-[#F5F2EC]">
                          Unggah bukti pengembalian dana (Refund)
                        </p>
                        <input
                          type="file"
                          name="buktiRefund"
                          accept="image/*,.pdf"
                          required
                          className="block w-full text-xs text-[#B8B1A6] file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:bg-[#24221F] file:text-[#F3EFEA] file:font-semibold"
                        />
                        <button
                          type="submit"
                          disabled={sedangProses}
                          className="px-4 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold disabled:opacity-40"
                        >
                          {sedangProses
                            ? 'Mengunggah...'
                            : 'Konfirmasi & Unggah Bukti Refund'}
                        </button>
                      </form>
                    )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </KetuaLayout>
  );
}