import { useMemo, useState } from 'react';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';

function formatRupiah(nominal) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(nominal) || 0);
}

function formatTanggalLengkap(tanggalStr) {
  if (!tanggalStr) return '-';
  const d = new Date(tanggalStr);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatTanggalJam(tanggalStr) {
  if (!tanggalStr) return '-';
  const d = new Date(tanggalStr);
  if (Number.isNaN(d.getTime())) return '-';
  const tgl = d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
  });
  const jam = d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${tgl}, ${jam.replace(':', '.')} WIB`;
}

function maskNomorRekening(noRek) {
  if (!noRek) return '';
  const bersih = String(noRek).trim();
  if (bersih.length <= 6) return bersih;
  return `${bersih.slice(0, 4)}xxxx${bersih.slice(-2)}`;
}

function singkatNamaPemilik(nama) {
  if (!nama) return '';
  const bagian = String(nama).trim().split(/\s+/);
  if (bagian.length === 1) return bagian[0];
  return `${bagian[0]} ${bagian[bagian.length - 1][0]}.`;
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

  // Ambil seluruh pengajuan terkait pembayaran & refund beserta data booth & bukti bayar
  const { data: daftarPengajuan } = await supabase
    .from('applications')
    .select(
      `
      id,
      event_id,
      booth_id,
      tenant_id,
      business_name,
      status,
      payment_due_at,
      refund_bank,
      refund_account_no,
      refund_account_name,
      refund_proof_path,
      refunded_at,
      created_at,
      booths (
        id,
        code,
        price
      ),
      payment_proofs (
        id,
        file_path,
        status,
        rejected_reason,
        uploaded_at,
        reviewed_at
      )
    `
    )
    .eq('event_id', acara.id)
    .in('status', [
      'awaiting_payment',
      'payment_review',
      'confirmed',
      'awaiting_refund',
      'refunded',
    ])
    .order('created_at', { ascending: true });

  return {
    props: {
      acara,
      acaraSaya: acaraSaya || [],
      member,
      profil: profil || { full_name: 'Ketua', email: claims.email || '' },
      pengajuanAwal: daftarPengajuan || [],
    },
  };
}

export default function PembayaranKetuaPage({
  acara,
  acaraSaya,
  member,
  profil,
  pengajuanAwal = [],
}) {
  const [daftarPengajuan, setDaftarPengajuan] = useState(pengajuanAwal);
  const [filterTab, setFilterTab] = useState('semua');

  // State khusus mode Refund (acara dibatalkan)
  const [selectedRefundId, setSelectedRefundId] = useState(() => {
    const pertama =
      pengajuanAwal.find((a) => a.status === 'awaiting_refund') ||
      pengajuanAwal.find((a) => a.status === 'refunded');
    return pertama?.id || null;
  });
  const [fileBuktiRefund, setFileBuktiRefund] = useState(null);
  const [sedangProsesRefund, setSedangProsesRefund] = useState(false);

  // State khusus mode Pembayaran Normal
  const [selectedPayId, setSelectedPayId] = useState(() => {
    const pertama =
      pengajuanAwal.find((a) => a.status === 'payment_review') ||
      pengajuanAwal[0];
    return pertama?.id || null;
  });
  const [alasanTolak, setAlasanTolak] = useState('');
  const [sedangProsesBayar, setSedangProsesBayar] = useState(false);

  const [pesan, setPesan] = useState(null);

  const isCancelled = acara.status === 'cancelled';
  const isKetua = member?.role === 'ketua';
  const bisaVerifikasi = isKetua || Boolean(member?.can_verify_payment);

  // =========================================================================
  // DATA & LOGIKA MODE REFUND (ACARA DIBATALKAN - K08)
  // =========================================================================
  const daftarRefund = useMemo(() => {
    return daftarPengajuan
      .filter((a) => ['awaiting_refund', 'refunded'].includes(a.status))
      .sort((a, b) => {
        if (a.status === b.status) return 0;
        return a.status === 'awaiting_refund' ? -1 : 1;
      });
  }, [daftarPengajuan]);

  const ringkasanRefund = useMemo(() => {
    const menunggu = daftarRefund.filter(
      (a) => a.status === 'awaiting_refund'
    ).length;
    const selesai = daftarRefund.filter((a) => a.status === 'refunded').length;
    const totalNominal = daftarRefund.reduce(
      (acc, a) => acc + Number(a.booths?.price || 0),
      0
    );
    return { menunggu, selesai, totalNominal };
  }, [daftarRefund]);

  const itemRefundAktif = useMemo(() => {
    return (
      daftarRefund.find((a) => a.id === selectedRefundId) ||
      daftarRefund[0] ||
      null
    );
  }, [daftarRefund, selectedRefundId]);

  const rekeningLengkap = Boolean(
    itemRefundAktif?.refund_bank &&
      itemRefundAktif?.refund_account_no &&
      itemRefundAktif?.refund_account_name
  );

  async function handleTandaiRefundSelesai() {
    if (!itemRefundAktif || !isKetua) return;
    if (!rekeningLengkap) {
      setPesan({
        jenis: 'error',
        teks: 'Data rekening tujuan refund belum diisi oleh tenant.',
      });
      return;
    }
    if (!fileBuktiRefund) {
      setPesan({
        jenis: 'error',
        teks: 'Pilih file bukti transfer refund terlebih dahulu.',
      });
      return;
    }

    setSedangProsesRefund(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const ekstensi = fileBuktiRefund.name.split('.').pop() || 'jpg';
      const storagePath = `${acara.id}/${itemRefundAktif.id}-${Date.now()}.${ekstensi}`;

      // 1. Unggah bukti transfer refund ke storage privat
      const { error: errUpload } = await supabase.storage
        .from('refund-proofs')
        .upload(storagePath, fileBuktiRefund, { upsert: true });

      if (errUpload) throw errUpload;

      // 2. Panggil RPC complete_refund sesuai Migrasi 9
      const { data: updatedApp, error: errRpc } = await supabase.rpc(
        'complete_refund',
        {
          p_application_id: itemRefundAktif.id,
          p_proof_path: storagePath,
        }
      );

      if (errRpc) throw errRpc;

      setDaftarPengajuan((prev) => {
        const next = prev.map((item) =>
          item.id === itemRefundAktif.id
            ? {
                ...item,
                status: 'refunded',
                refund_proof_path: updatedApp?.refund_proof_path || storagePath,
                refunded_at: updatedApp?.refunded_at || new Date().toISOString(),
              }
            : item
        );
        const berikutnya = next.find((a) => a.status === 'awaiting_refund');
        if (berikutnya) setSelectedRefundId(berikutnya.id);
        return next;
      });

      setFileBuktiRefund(null);
      setPesan({
        jenis: 'sukses',
        teks: `Refund untuk ${itemRefundAktif.business_name} (Booth ${
          itemRefundAktif.booths?.code || '-'
        }) ditandai selesai.`,
      });
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal menyelesaikan refund.',
      });
    } finally {
      setSedangProsesRefund(false);
    }
  }

  // =========================================================================
  // DATA & LOGIKA MODE PEMBAYARAN NORMAL
  // =========================================================================
  const daftarPembayaranNormal = useMemo(() => {
    const list = daftarPengajuan.filter((a) =>
      ['awaiting_payment', 'payment_review', 'confirmed'].includes(a.status)
    );
    if (filterTab === 'semua') return list;
    return list.filter((a) => a.status === filterTab);
  }, [daftarPengajuan, filterTab]);

  const itemPayAktif = useMemo(() => {
    return (
      daftarPembayaranNormal.find((a) => a.id === selectedPayId) ||
      daftarPembayaranNormal[0] ||
      null
    );
  }, [daftarPembayaranNormal, selectedPayId]);

  async function handleVerifikasiPembayaran(keputusan) {
    if (!itemPayAktif || !bisaVerifikasi) return;
    if (keputusan === 'reject' && !alasanTolak.trim()) {
      setPesan({
        jenis: 'error',
        teks: 'Alasan penolakan bukti transfer wajib diisi.',
      });
      return;
    }

    setSedangProsesBayar(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const rpcName =
        keputusan === 'approve'
          ? 'approve_payment'
          : 'reject_payment';
      const params =
        keputusan === 'approve'
          ? { p_application_id: itemPayAktif.id }
          : {
              p_application_id: itemPayAktif.id,
              p_reason: alasanTolak.trim(),
            };

      const { error } = await supabase.rpc(rpcName, params);
      if (error) throw error;

      const statusBaru =
        keputusan === 'approve' ? 'confirmed' : 'awaiting_payment';

      setDaftarPengajuan((prev) =>
        prev.map((item) =>
          item.id === itemPayAktif.id ? { ...item, status: statusBaru } : item
        )
      );
      setAlasanTolak('');
      setPesan({
        jenis: 'sukses',
        teks:
          keputusan === 'approve'
            ? `Pembayaran ${itemPayAktif.business_name} berhasil diverifikasi.`
            : `Bukti transfer ${itemPayAktif.business_name} ditolak.`,
      });
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal memproses verifikasi pembayaran.',
      });
    } finally {
      setSedangProsesBayar(false);
    }
  }

  // =========================================================================
  // RENDER TAMPILAN K08: REFUND (JIKA ACARA DIBATALKAN)
  // =========================================================================
  if (isCancelled) {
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
            {/* Banner Peringatan Acara Dibatalkan */}
            <div className="rounded-2xl bg-[#271819] border border-[#472527] px-5 py-4 flex items-start gap-3.5">
              <div className="mt-0.5 text-[#E88484] shrink-0">
                <svg
                  className="w-5 h-5"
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
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-[#F5C2C2]">
                  {acara.name} dibatalkan panitia pada{' '}
                  {formatTanggalLengkap(acara.cancelled_at)}
                </p>
                <p className="text-xs text-[#C79B9B]">
                  Pengajuan dan pembayaran baru dihentikan. Semua pembayaran
                  terverifikasi dikembalikan penuh secara manual.
                </p>
              </div>
            </div>

            {/* Header Refund */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
                <span>
                  {isKetua ? 'KETUA ACARA' : 'PANITIA'} · {acara.name}
                </span>
                <span className="w-7 h-[1px] bg-[#463F35]" />
              </div>

              <h1 className="text-3xl md:text-[34px] font-extrabold tracking-tight text-[#F7F4EF] leading-tight">
                Refund
              </h1>

              <p className="text-xs text-[#8C857B]">
                {ringkasanRefund.menunggu} menunggu refund ·{' '}
                {ringkasanRefund.selesai} selesai · total{' '}
                {formatRupiah(ringkasanRefund.totalNominal)}
              </p>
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

            {/* Grid 2 Kolom: Tabel Refund (7 Kolom) & Panel Tandai Refund Selesai (5 Kolom) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* TABEL DAFTAR REFUND */}
              <div className="lg:col-span-7 bg-[#181715] rounded-2xl border border-[#2A2825] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#262422] text-[11px] font-medium text-[#7D766D]">
                        <th className="py-3.5 px-5">Usaha</th>
                        <th className="py-3.5 px-3">Booth</th>
                        <th className="py-3.5 px-3">Nominal</th>
                        <th className="py-3.5 px-3">Rekening tujuan</th>
                        <th className="py-3.5 px-5 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#23211F] text-xs">
                      {daftarRefund.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-12 text-center text-[#7D766D]"
                          >
                            Tidak ada pembayaran terverifikasi yang perlu
                            di-refund.
                          </td>
                        </tr>
                      ) : (
                        daftarRefund.map((item) => {
                          const aktif = item.id === itemRefundAktif?.id;
                          const adaRekening = Boolean(
                            item.refund_bank &&
                              item.refund_account_no &&
                              item.refund_account_name
                          );

                          return (
                            <tr
                              key={item.id}
                              onClick={() => {
                                setSelectedRefundId(item.id);
                                setFileBuktiRefund(null);
                                setPesan(null);
                              }}
                              className={`cursor-pointer transition ${
                                aktif
                                  ? 'bg-[#221F1A]'
                                  : 'hover:bg-[#1D1B19]'
                              }`}
                            >
                              <td className="py-4 px-5 font-bold text-[#F5F2EC] whitespace-nowrap">
                                {item.business_name}
                              </td>
                              <td className="py-4 px-3 text-[#9D968C] whitespace-nowrap">
                                {item.booths?.code || '-'}
                              </td>
                              <td className="py-4 px-3 text-[#D6D0C7] whitespace-nowrap">
                                {formatRupiah(item.booths?.price)}
                              </td>
                              <td className="py-4 px-3 whitespace-nowrap">
                                {adaRekening ? (
                                  <span className="text-[#B8B1A6]">
                                    {item.refund_bank}{' '}
                                    {maskNomorRekening(item.refund_account_no)}{' '}
                                    ·{' '}
                                    {singkatNamaPemilik(
                                      item.refund_account_name
                                    )}
                                  </span>
                                ) : (
                                  <span className="text-[#E07A8C] font-medium">
                                    Belum diisi tenant
                                  </span>
                                )}
                              </td>
                              <td className="py-4 px-5 text-right whitespace-nowrap">
                                {item.status === 'refunded' ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#17281F] border border-[#244433] text-[11px] font-medium text-[#7ED9A4]">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#7ED9A4]" />
                                    Refund Selesai
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#2B1B24] border border-[#4A293B] text-[11px] font-medium text-[#E084B3]">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#E084B3]" />
                                    Menunggu Refund
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* PANEL KANAN: TANDAI REFUND SELESAI */}
              <div className="lg:col-span-5 bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-5">
                <h2 className="text-base font-bold text-[#F5F2EC]">
                  Tandai refund selesai
                </h2>

                {!itemRefundAktif ? (
                  <p className="text-xs text-[#7D766D] py-6 text-center">
                    Pilih salah satu tenant di tabel sebelah kiri.
                  </p>
                ) : (
                  <>
                    {/* Kartu Detail Rekening Lengkap */}
                    <div className="rounded-xl bg-[#1D1C1A] border border-[#292724] p-4 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#8C857B]">Usaha</span>
                        <span className="font-bold text-[#F5F2EC]">
                          {itemRefundAktif.business_name} ·{' '}
                          {itemRefundAktif.booths?.code || '-'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#8C857B]">Nominal</span>
                        <span className="font-bold text-[#F5F2EC]">
                          {formatRupiah(itemRefundAktif.booths?.price)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#8C857B]">Ke rekening</span>
                        <span className="font-bold text-[#F5F2EC]">
                          {rekeningLengkap
                            ? `${itemRefundAktif.refund_bank} ${itemRefundAktif.refund_account_no}`
                            : 'Belum diisi tenant'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#8C857B]">Atas nama</span>
                        <span className="font-bold text-[#F5F2EC]">
                          {itemRefundAktif.refund_account_name || '-'}
                        </span>
                      </div>
                    </div>

                    {itemRefundAktif.status === 'refunded' ? (
                      <div className="rounded-xl bg-[#16261E] border border-[#264D39] p-4 text-xs text-[#A8E6C3] space-y-1">
                        <p className="font-bold">Refund telah diselesaikan</p>
                        <p className="text-[11px] text-[#84C7A3]">
                          Diproses pada{' '}
                          {formatTanggalJam(itemRefundAktif.refunded_at)}.
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Area Upload Bukti Transfer Refund */}
                        <label className="block rounded-xl bg-[#1F1C18] border border-dashed border-[#4D4438] hover:border-[#786956] p-6 text-center cursor-pointer transition space-y-1.5">
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            disabled={!isKetua || sedangProsesRefund}
                            onChange={(e) =>
                              setFileBuktiRefund(e.target.files?.[0] || null)
                            }
                            className="hidden"
                          />
                          <div className="w-8 h-8 mx-auto rounded-lg flex items-center justify-center text-[#A89F91]">
                            <svg
                              className="w-5 h-5"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                              <polyline points="17 8 12 3 7 8" />
                              <line x1="12" y1="3" x2="12" y2="15" />
                            </svg>
                          </div>
                          <p className="text-xs font-bold text-[#EAE5DC]">
                            {fileBuktiRefund
                              ? fileBuktiRefund.name
                              : 'Unggah bukti transfer refund'}
                          </p>
                          <p className="text-[11px] text-[#7D766D]">
                            Disimpan privat, terlihat oleh tenant
                          </p>
                        </label>

                        {/* Tombol Utama Tandai Refund Selesai */}
                        {isKetua ? (
                          <button
                            type="button"
                            disabled={
                              sedangProsesRefund ||
                              !rekeningLengkap ||
                              !fileBuktiRefund
                            }
                            onClick={handleTandaiRefundSelesai}
                            className="w-full py-3 px-4 rounded-xl bg-[#A3D9BE] text-[#13241B] text-xs font-bold hover:opacity-90 disabled:opacity-40 transition"
                          >
                            {sedangProsesRefund
                              ? 'Menyimpan bukti refund...'
                              : 'Tandai Refund Selesai'}
                          </button>
                        ) : (
                          <p className="text-[11px] text-center text-[#8C857B]">
                            Hanya Ketua acara yang dapat menandai refund
                            selesai.
                          </p>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </KetuaLayout>
    );
  }

  // =========================================================================
  // RENDER TAMPILAN PEMBAYARAN NORMAL (ACARA AKTIF / SELESAI)
  // =========================================================================
  const totalMasuk = daftarPengajuan
    .filter((a) => a.status === 'confirmed')
    .reduce((acc, a) => acc + Number(a.booths?.price || 0), 0);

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
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
                <span>
                  {isKetua ? 'KETUA ACARA' : 'PANITIA'} · {acara.name}
                </span>
                <span className="w-7 h-[1px] bg-[#463F35]" />
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                Pembayaran
              </h1>
              <p className="text-xs text-[#8C857B]">
                Total terkonfirmasi: {formatRupiah(totalMasuk)}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { id: 'semua', label: 'Semua' },
                { id: 'payment_review', label: 'Perlu Verifikasi' },
                { id: 'awaiting_payment', label: 'Menunggu Bayar' },
                { id: 'confirmed', label: 'Terkonfirmasi' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                    filterTab === tab.id
                      ? 'bg-[#E5D5BC] text-[#171614] border-[#E5D5BC]'
                      : 'bg-[#181715] text-[#9D968C] border-[#2A2825] hover:text-[#F3EFEA]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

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

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-[#181715] rounded-2xl border border-[#2A2825] overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#262422] text-[11px] font-medium text-[#7D766D]">
                    <th className="py-3.5 px-5">Usaha</th>
                    <th className="py-3.5 px-3">Booth</th>
                    <th className="py-3.5 px-3">Nominal</th>
                    <th className="py-3.5 px-5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#23211F] text-xs">
                  {daftarPembayaranNormal.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-12 text-center text-[#7D766D]"
                      >
                        Belum ada data pembayaran pada kategori ini.
                      </td>
                    </tr>
                  ) : (
                    daftarPembayaranNormal.map((item) => {
                      const aktif = item.id === itemPayAktif?.id;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => setSelectedPayId(item.id)}
                          className={`cursor-pointer transition ${
                            aktif ? 'bg-[#221F1A]' : 'hover:bg-[#1D1B19]'
                          }`}
                        >
                          <td className="py-4 px-5 font-bold text-[#F5F2EC]">
                            {item.business_name}
                          </td>
                          <td className="py-4 px-3 text-[#9D968C]">
                            {item.booths?.code || '-'}
                          </td>
                          <td className="py-4 px-3 text-[#D6D0C7]">
                            {formatRupiah(item.booths?.price)}
                          </td>
                          <td className="py-4 px-5 text-right">
                            {item.status === 'confirmed' ? (
                              <span className="px-2.5 py-1 rounded-full bg-[#17281F] border border-[#244433] text-[11px] text-[#7ED9A4]">
                                Terkonfirmasi
                              </span>
                            ) : item.status === 'payment_review' ? (
                              <span className="px-2.5 py-1 rounded-full bg-[#1B2234] border border-[#293552] text-[11px] text-[#7FA6F7]">
                                Perlu Verifikasi
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full bg-[#2C2316] border border-[#523F22] text-[11px] text-[#E8C587]">
                                Menunggu Bayar
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-5 bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-4">
              <h2 className="text-base font-bold text-[#F5F2EC]">
                Detail verifikasi
              </h2>
              {!itemPayAktif ? (
                <p className="text-xs text-[#7D766D] py-6 text-center">
                  Pilih transaksi di sebelah kiri untuk melihat detail.
                </p>
              ) : (
                <div className="space-y-4 text-xs">
                  <div className="rounded-xl bg-[#1D1C1A] border border-[#292724] p-4 space-y-2">
                    <div className="flex justify-between">
                      <span className="text-[#8C857B]">Usaha</span>
                      <span className="font-bold text-[#F5F2EC]">
                        {itemPayAktif.business_name}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#8C857B]">Booth</span>
                      <span className="font-bold text-[#F5F2EC]">
                        {itemPayAktif.booths?.code || '-'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#8C857B]">Tagihan</span>
                      <span className="font-bold text-[#F5F2EC]">
                        {formatRupiah(itemPayAktif.booths?.price)}
                      </span>
                    </div>
                    {itemPayAktif.payment_due_at && (
                      <div className="flex justify-between">
                        <span className="text-[#8C857B]">Batas bayar</span>
                        <span className="text-[#D6D0C7]">
                          {formatTanggalJam(itemPayAktif.payment_due_at)}
                        </span>
                      </div>
                    )}
                  </div>

                  {itemPayAktif.status === 'payment_review' && bisaVerifikasi && (
                    <div className="space-y-3">
                      <textarea
                        rows={2}
                        value={alasanTolak}
                        onChange={(e) => setAlasanTolak(e.target.value)}
                        placeholder="Isi alasan jika menolak bukti transfer..."
                        className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] p-3 text-xs text-[#F3EFEA] placeholder-[#6E6860] focus:outline-none"
                      />
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          disabled={sedangProsesBayar}
                          onClick={() => handleVerifikasiPembayaran('reject')}
                          className="py-2.5 px-4 rounded-xl bg-[#331D1E] border border-[#52292B] text-[#F5B7B7] font-semibold hover:bg-[#422425] disabled:opacity-50"
                        >
                          Tolak Bukti
                        </button>
                        <button
                          type="button"
                          disabled={sedangProsesBayar}
                          onClick={() => handleVerifikasiPembayaran('approve')}
                          className="py-2.5 px-4 rounded-xl bg-[#E5D5BC] text-[#171614] font-bold hover:opacity-90 disabled:opacity-50"
                        >
                          Verifikasi Sah
                        </button>
                      </div>
                    </div>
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