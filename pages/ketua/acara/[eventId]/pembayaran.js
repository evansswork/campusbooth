import { useEffect, useMemo, useState } from 'react';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import PopupGalat from '../../../../components/ketua/PopupGalat';
import { buatGalat } from '../../../../components/ketua/pesanGalat';
import BingkaiDialog from '../../../../components/ketua/BingkaiDialog';
import DialogBatalReservasi, {
  lewatTenggatBayar,
} from '../../../../components/ketua/DialogBatalReservasi';
import DialogKonfirmasi from '../../../../components/ketua/DialogKonfirmasi';
import {
  formatRupiah,
  formatTanggalJam,
  formatTanggalLengkap,
  formatTanggalPendek,
} from '../../../../components/ketua/format';
import { bukaFileSementara } from '../../../../components/ketua/fileSementara';
import { dariInputWib, keInputWib } from '../../../../components/ketua/waktuWib';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';
import { BUCKET, PATH, cekFile, linkSementara } from '@/lib/storage';

// Bukti yang masih menunggu verifikasi saat acara dibatalkan ikut tampil di mode
// refund, karena baru bisa dikembalikan setelah buktinya diterima.
const URUTAN_STATUS_REFUND = ['payment_review', 'awaiting_refund', 'refunded'];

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

const SATU_JAM = 60 * 60 * 1000;

// H-1 pukul 23.59 WIB.
function batasHMinSatu(acara) {
  const mulai = new Date(`${acara?.start_date}T00:00:00+07:00`).getTime();
  return Number.isNaN(mulai) ? null : new Date(mulai - 60 * 1000);
}

// Usulan awal 2 × 24 jam, dibatasi sampai H-1. Kontrak data tidak mengatur tenggat
// setelah H-1, jadi hasilnya null dan verifikator wajib mengisinya sendiri.
function hitungDefaultTenggatUlang(acara, sekarang) {
  const kini = new Date(sekarang).getTime();
  const batas = batasHMinSatu(acara);
  if (batas && batas.getTime() <= kini) return null;
  const duaHari = new Date(kini + 48 * SATU_JAM);
  return batas && batas < duaHari ? batas : duaHari;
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
    console.error('[pembayaran] Gagal memuat profil:', errProfil);
  }
  if (errAcaraSaya) {
    console.error('[pembayaran] Gagal memuat acaraSaya:', errAcaraSaya);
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
      console.error('[pembayaran] Gagal memuat acara:', errAcara);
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

  const isKetua = member.role === 'ketua';
  const bisaVerifikasi = isKetua || Boolean(member.can_verify_payment);

  if (!bisaVerifikasi) {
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
      id,
      event_id,
      booth_id,
      tenant_id,
      business_name,
      status,
      amount,
      price_snapshot,
      payment_deadline,
      is_reopened_slot,
      reservation_number,
      letter_emailed_at,
      verified_at,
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
        resubmit_deadline,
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

  if (errPengajuan) {
    console.error('[pembayaran] Gagal memuat daftar pengajuan:', errPengajuan);
  }

  const pengajuanLengkap = (daftarPengajuan || []).map((item) => {
    const proofs = [...(item.payment_proofs || [])].sort(
      (a, b) => new Date(a.uploaded_at || 0) - new Date(b.uploaded_at || 0)
    );
    const latestProof = proofs[proofs.length - 1] || null;

    return {
      ...item,
      nominal_tagihan:
        item.amount ?? item.price_snapshot ?? item.booths?.price ?? 0,
      latest_proof: latestProof,
      is_pdf_proof: Boolean(
        latestProof?.file_path?.toLowerCase().endsWith('.pdf')
      ),
    };
  });

  return {
    props: {
      acara,
      acaraSaya: acaraSaya || [],
      member,
      profil: {
        ...(profil || { full_name: isKetua ? 'Ketua' : 'Panitia' }),
        email: claims.email || '',
      },
      pengajuanAwal: pengajuanLengkap,
      waktuServer: new Date().toISOString(),
    },
  };
}

// Bukti transfer + checklist + tombol terima/tolak. Dipakai di mode normal dan
// mode refund. Pasang `key` per bukti agar centang dan alasan mulai kosong lagi
// setiap kali tenant yang dipilih berganti.
function PanelVerifikasiBukti({
  item,
  acara,
  waktuServer,
  bisaVerifikasi,
  sedangProses,
  onKeputusan,
  onGalat,
}) {
  const isCancelled = acara.status === 'cancelled';
  const pathBukti = item.latest_proof?.file_path || null;
  const [cekNominal, setCekNominal] = useState(false);
  const [cekRekening, setCekRekening] = useState(false);
  const [cekTenggat, setCekTenggat] = useState(false);
  const [alasanTolak, setAlasanTolak] = useState('');
  const [tenggatUlang, setTenggatUlang] = useState(() =>
    keInputWib(hitungDefaultTenggatUlang(acara, waktuServer))
  );
  const [urlGambar, setUrlGambar] = useState(null);
  const [gagalMuat, setGagalMuat] = useState(false);

  const batasHMin1 = batasHMinSatu(acara);
  const lewatHMin1 = Boolean(batasHMin1 && batasHMin1 <= new Date(waktuServer));
  // Aturan reject_payment_proof: slot yang dibuka ulang tidak boleh melewati H-1.
  const tidakBisaUlang = !isCancelled && item.is_reopened_slot && lewatHMin1;

  // Tautan bukti berlaku 60 detik, jadi baru dibuat saat buktinya dipilih.
  useEffect(() => {
    if (!pathBukti || item.is_pdf_proof) return undefined;
    let aktif = true;
    linkSementara(createClient(), BUCKET.BUKTI_BAYAR, pathBukti)
      .then((url) => aktif && setUrlGambar(url))
      .catch((err) => {
        console.error('[pembayaran] Gagal membuat tautan bukti:', err);
        if (aktif) setGagalMuat(true);
      });
    return () => {
      aktif = false;
    };
  }, [pathBukti, item.is_pdf_proof]);

  function handleBukaBukti() {
    bukaFileSementara(createClient(), BUCKET.BUKTI_BAYAR, pathBukti, {
      onGalat: (err) => onGalat(buatGalat('Bukti transfer gagal dibuka', err)),
    });
  }

  return (
    <div className="space-y-5">
      <div
        className={`grid grid-cols-1 gap-5 items-start ${
          isCancelled ? '' : 'md:grid-cols-2'
        }`}
      >
        {/* Pratinjau Bukti Transfer */}
        <div className="rounded-xl bg-[#131312] border border-[#2A2825] p-4 space-y-3">
          <p className="text-[11px] font-semibold text-[#8C857B]">
            Bukti transfer
          </p>
          {!pathBukti || gagalMuat ? (
            <div className="rounded-xl bg-[#1A1917] border border-[#282623] p-5 text-center space-y-1.5">
              <p className="text-xs font-semibold text-[#9D968C]">
                Pratinjau file bukti transfer tidak tersedia
              </p>
              <p className="text-[11px] text-[#9D968C]">
                Diunggah {formatTanggalJam(item.latest_proof?.uploaded_at)}
              </p>
              {pathBukti && (
                <button
                  type="button"
                  onClick={handleBukaBukti}
                  className="text-[11px] text-[#E5D5BC] underline"
                >
                  Buka di tab baru
                </button>
              )}
            </div>
          ) : item.is_pdf_proof ? (
            <button
              type="button"
              onClick={handleBukaBukti}
              className="w-full flex flex-col items-center justify-center h-44 rounded-lg bg-[#1A1917] border border-[#2F2D29] hover:border-[#E5D5BC] transition gap-1.5"
            >
              <span className="text-xs font-bold text-[#E5D5BC]">
                Dokumen Bukti Transfer (PDF)
              </span>
              <span className="text-[11px] text-[#9D968C] underline">
                Klik untuk membuka PDF di tab baru
              </span>
            </button>
          ) : urlGambar ? (
            <button
              type="button"
              onClick={handleBukaBukti}
              title="Buka bukti di tab baru"
              className="block w-full rounded-lg overflow-hidden border border-[#2F2D29]"
            >
              <img
                src={urlGambar}
                alt="Bukti transfer"
                onError={() => setGagalMuat(true)}
                className="w-full h-52 object-cover"
              />
            </button>
          ) : (
            <div className="h-52 rounded-lg bg-[#1A1917] border border-[#2F2D29] flex items-center justify-center text-[11px] text-[#9D968C]">
              Memuat bukti...
            </div>
          )}
        </div>

        {/* Checklist Cocokkan */}
        <div className="space-y-4">
          <div className="space-y-2.5">
            <p className="text-xs font-bold text-[#EAE5DC]">
              Cocokkan
            </p>

            <label className="flex items-center gap-2.5 text-xs text-[#D6D0C7] cursor-pointer">
              <input
                type="checkbox"
                checked={cekNominal}
                onChange={(e) =>
                  setCekNominal(e.target.checked)
                }
                className="w-4 h-4 rounded accent-[#7ED9A4]"
              />
              <span>Nominal sama dengan tagihan</span>
            </label>

            <label className="flex items-center gap-2.5 text-xs text-[#D6D0C7] cursor-pointer">
              <input
                type="checkbox"
                checked={cekRekening}
                onChange={(e) =>
                  setCekRekening(e.target.checked)
                }
                className="w-4 h-4 rounded accent-[#7ED9A4]"
              />
              <span>Rekening tujuan benar</span>
            </label>

            <label className="flex items-center gap-2.5 text-xs text-[#D6D0C7] cursor-pointer">
              <input
                type="checkbox"
                checked={cekTenggat}
                onChange={(e) =>
                  setCekTenggat(e.target.checked)
                }
                className="w-4 h-4 rounded accent-[#7ED9A4]"
              />
              <span>Diunggah sebelum tenggat</span>
            </label>
          </div>

          <div className="p-3 rounded-xl bg-[#131312] border border-[#262422] text-[11px] text-[#9D968C] leading-relaxed">
            {isCancelled ? (
              <>
                Acara sudah dibatalkan. Jika bukti diterima,
                tenant masuk ke daftar{' '}
                <span className="font-bold text-[#E8E3DA]">
                  Menunggu Refund
                </span>
                .
              </>
            ) : (
              <>
                Setelah diverifikasi,{' '}
                <span className="font-bold text-[#E8E3DA]">
                  {item.booths?.code || 'Booth'}
                </span>{' '}
                menjadi Terisi dan surat PDF otomatis dikirim ke
                email tenant.
              </>
            )}
          </div>

          <button
            type="button"
            disabled={
              sedangProses ||
              !bisaVerifikasi ||
              !cekNominal ||
              !cekRekening ||
              !cekTenggat
            }
            onClick={() =>
              onKeputusan(item, 'approve', '')
            }
            className="w-full py-3 px-4 rounded-xl bg-[#9AD6B8] text-[#13241B] text-xs font-bold hover:opacity-90 disabled:opacity-40 transition"
          >
            {sedangProses
              ? 'Memproses...'
              : isCancelled
                ? 'Terima bukti transfer'
                : 'Verifikasi pembayaran'}
          </button>
        </div>
      </div>

      {/* Bagian Minta Unggah Ulang */}
      <div className="pt-4 border-t border-[#252320] space-y-3">
        <p className="text-xs font-bold text-[#D6D0C7]">
          Ada yang tidak cocok?
        </p>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={alasanTolak}
            onChange={(e) => setAlasanTolak(e.target.value)}
            placeholder="Alasan, contoh: nominal kurang Rp50.000"
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#131312] border border-[#2A2825] text-xs text-[#E8E3DA] placeholder-[#6B655D] focus:outline-none focus:border-[#E5D5BC]"
          />
          <button
            type="button"
            disabled={
              sedangProses ||
              !bisaVerifikasi ||
              !alasanTolak.trim() ||
              tidakBisaUlang ||
              (!isCancelled && !tenggatUlang)
            }
            onClick={() =>
              onKeputusan(
                item,
                'reject',
                alasanTolak,
                isCancelled ? null : dariInputWib(tenggatUlang)
              )
            }
            className="px-4 py-2.5 rounded-xl bg-[#24221F] border border-[#34312D] text-xs font-bold text-[#E8E3DA] hover:bg-[#2E2B27] disabled:opacity-40 transition whitespace-nowrap"
          >
            {isCancelled ? 'Tolak bukti' : 'Minta unggah ulang'}
          </button>
        </div>
        {!isCancelled && !tidakBisaUlang && (
          <label className="flex flex-wrap items-center gap-2.5 text-[11px] text-[#8C857B]">
            <span className="font-semibold text-[#D6D0C7]">
              Tenggat unggah ulang (WIB)
            </span>
            <input
              type="datetime-local"
              value={tenggatUlang}
              onChange={(e) => setTenggatUlang(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#131312] border border-[#2A2825] text-xs text-[#E8E3DA] focus:outline-none focus:border-[#C9A97A] [color-scheme:dark]"
            />
            {lewatHMin1 && (
              <span className="basis-full">
                Sudah lewat H-1 acara. Tenggat wajib diisi sendiri sebelum bukti
                bisa ditolak.
              </span>
            )}
          </label>
        )}
        {tidakBisaUlang && (
          <p className="text-[11px] text-[#E8C587] leading-relaxed">
            Booth ini dari slot yang dibuka ulang dan sudah lewat H-1, jadi
            tenant tidak bisa diminta mengunggah ulang.
          </p>
        )}
        {isCancelled && (
          <p className="text-[11px] text-[#8C857B] leading-relaxed">
            Jika ditolak, pengajuan langsung dibatalkan dan tidak
            ada dana yang dikembalikan.
          </p>
        )}
      </div>
    </div>
  );
}

export default function PembayaranKetuaPage({
  acara,
  acaraSaya,
  member,
  profil,
  pengajuanAwal = [],
  waktuServer,
}) {
  const [daftarPengajuan, setDaftarPengajuan] = useState(pengajuanAwal);
  const [filterTab, setFilterTab] = useState('semua');

  // State khusus mode Refund (acara dibatalkan)
  const [selectedRefundId, setSelectedRefundId] = useState(() => {
    const pertama =
      pengajuanAwal.find((a) => a.status === 'payment_review') ||
      pengajuanAwal.find((a) => a.status === 'awaiting_refund') ||
      pengajuanAwal.find((a) => a.status === 'refunded');
    return pertama?.id || null;
  });
  const [fileBuktiRefund, setFileBuktiRefund] = useState(null);
  const [modalRefund, setModalRefund] = useState(false);
  const [sedangProsesRefund, setSedangProsesRefund] = useState(false);

  // State khusus mode Pembayaran Normal
  const [selectedPayId, setSelectedPayId] = useState(() => {
    const pertama =
      pengajuanAwal.find((a) => a.status === 'payment_review') ||
      pengajuanAwal.find((a) => a.status === 'confirmed') ||
      pengajuanAwal[0];
    return pertama?.id || null;
  });
  const [sedangProsesBayar, setSedangProsesBayar] = useState(false);
  const [dialogBatal, setDialogBatal] = useState(null); // { item, lewatTenggat }
  const [sedangKirimUlangSurat, setSedangKirimUlangSurat] = useState(false);

  // State Modal K16: Tandai Tenant Mengundurkan Diri
  const [modalMundurTerbuka, setModalMundurTerbuka] = useState(false);
  const [catatanMundur, setCatatanMundur] = useState('');
  const [sedangProsesMundur, setSedangProsesMundur] = useState(false);

  const [pesan, setPesan] = useState(null);

  const isCancelled = acara.status === 'cancelled';
  const isKetua = member?.role === 'ketua';
  const bisaVerifikasi = isKetua || Boolean(member?.can_verify_payment);

  // Hitung tanggal H-1 dan H-2 acara untuk info pembukaan booth kembali saat tenant mundur
  const infoJadwalHMin1 = useMemo(() => {
    const startRaw =
      acara.start_date || acara.event_date || acara.starts_at || null;
    if (!startRaw) {
      return {
        sudahMasukHMin1: false,
        batasBukaKembali: 'H-2, 23.59',
        tanggalHMin1: 'H-1 acara',
      };
    }

    const tglAcara = new Date(
      typeof startRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startRaw)
        ? `${startRaw}T00:00:00+07:00`
        : startRaw
    );
    const SATU_HARI = 24 * 60 * 60 * 1000;
    const tglHMin1 = new Date(tglAcara.getTime() - SATU_HARI);
    const tglHMin2 = new Date(tglAcara.getTime() - 2 * SATU_HARI);

    const sekarang = new Date();
    const sudahMasukHMin1 = sekarang >= tglHMin1;

    return {
      sudahMasukHMin1,
      batasBukaKembali: `${formatTanggalPendek(tglHMin2)}, 23.59`,
      tanggalHMin1: formatTanggalPendek(tglHMin1),
    };
  }, [acara.start_date, acara.event_date, acara.starts_at]);

  // =========================================================================
  // DATA & LOGIKA MODE REFUND (ACARA DIBATALKAN - K08)
  // =========================================================================
  const daftarRefund = useMemo(() => {
    return daftarPengajuan
      .filter((a) => URUTAN_STATUS_REFUND.includes(a.status))
      .sort(
        (a, b) =>
          URUTAN_STATUS_REFUND.indexOf(a.status) -
          URUTAN_STATUS_REFUND.indexOf(b.status)
      );
  }, [daftarPengajuan]);

  const ringkasanRefund = useMemo(() => {
    const menunggu = daftarRefund.filter(
      (a) => a.status === 'awaiting_refund'
    ).length;
    const selesai = daftarRefund.filter((a) => a.status === 'refunded').length;
    const perluVerifikasi = daftarRefund.filter(
      (a) => a.status === 'payment_review'
    ).length;
    const totalNominal = daftarRefund
      .filter((a) => a.status !== 'payment_review')
      .reduce((acc, a) => acc + Number(a.nominal_tagihan || 0), 0);
    return { perluVerifikasi, menunggu, selesai, totalNominal };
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

  function bukaModalRefund() {
    if (!itemRefundAktif || !isKetua) return;
    if (!rekeningLengkap) {
      setPesan(
        buatGalat(
          'Refund belum bisa diselesaikan',
          'Data rekening tujuan refund belum diisi oleh tenant.'
        )
      );
      return;
    }
    if (!fileBuktiRefund) {
      setPesan(
        buatGalat(
          'Refund belum bisa diselesaikan',
          'Pilih file bukti transfer refund terlebih dahulu.'
        )
      );
      return;
    }

    const errFile = cekFile(BUCKET.BUKTI_REFUND, fileBuktiRefund);
    if (errFile) {
      setPesan(buatGalat('Bukti refund tidak bisa dipakai', errFile));
      return;
    }

    setPesan(null);
    setModalRefund(true);
  }

  async function handleTandaiRefundSelesai() {
    if (!itemRefundAktif || !fileBuktiRefund || !isKetua || sedangProsesRefund) {
      return;
    }

    setSedangProsesRefund(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const storagePath = PATH.buktiRefund(acara.id, itemRefundAktif.id, fileBuktiRefund);

      const { error: errUpload } = await supabase.storage
        .from(BUCKET.BUKTI_REFUND)
        .upload(storagePath, fileBuktiRefund, { upsert: false });

      if (errUpload) throw errUpload;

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
      setModalRefund(false);
      setPesan({
        jenis: 'sukses',
        teks: `Refund untuk ${itemRefundAktif.business_name} (Booth ${
          itemRefundAktif.booths?.code || '-'
        }) ditandai selesai.`,
      });
    } catch (err) {
      setPesan(buatGalat('Refund gagal diselesaikan', err));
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

  const jumlahPerTab = useMemo(() => {
    const aktif = daftarPengajuan.filter((a) =>
      ['awaiting_payment', 'payment_review', 'confirmed'].includes(a.status)
    );
    return {
      semua: aktif.length,
      payment_review: aktif.filter((a) => a.status === 'payment_review').length,
      awaiting_payment: aktif.filter((a) => a.status === 'awaiting_payment')
        .length,
      confirmed: aktif.filter((a) => a.status === 'confirmed').length,
    };
  }, [daftarPengajuan]);

  const itemPayAktif = useMemo(() => {
    return (
      daftarPembayaranNormal.find((a) => a.id === selectedPayId) ||
      daftarPembayaranNormal[0] ||
      null
    );
  }, [daftarPembayaranNormal, selectedPayId]);

  async function handleVerifikasiPembayaran(
    item,
    keputusan,
    alasan,
    tenggatUlang = null
  ) {
    if (!item || !bisaVerifikasi) return;
    if (keputusan === 'reject' && !alasan.trim()) {
      setPesan(
        buatGalat(
          'Bukti transfer belum bisa ditolak',
          'Alasan penolakan bukti transfer wajib diisi.'
        )
      );
      return;
    }

    if (keputusan === 'reject' && !isCancelled) {
      const batas = batasHMinSatu(acara);
      const tenggat = new Date(tenggatUlang);
      let alasanTenggat = null;
      if (!tenggatUlang || !(tenggat > new Date())) {
        alasanTenggat = 'Tenggat unggah ulang harus berada di masa depan.';
      } else if (item.is_reopened_slot && batas && tenggat > batas) {
        alasanTenggat = `Booth ini dari slot yang dibuka ulang, jadi tenggatnya paling lambat ${formatTanggalJam(batas)}.`;
      }
      if (alasanTenggat) {
        setPesan(
          buatGalat('Bukti transfer belum bisa ditolak', alasanTenggat)
        );
        return;
      }
    }

    setSedangProsesBayar(true);
    setPesan(null);

    try {
      if (keputusan === 'approve') {
        // Wajib lewat API Route agar RPC verify_payment + PDF + Email Nodemailer berjalan atomik
        const res = await fetch(
          `/api/payments/${item.id}/verify`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }
        );
        const json = await res.json();
        if (!res.ok) {
          throw new Error(
            json?.error || json?.message || 'Gagal memverifikasi pembayaran.'
          );
        }

        // Di acara yang dibatalkan, bukti yang diterima menjadi Menunggu Refund.
        const dataPengajuan = json.pengajuan || {};
        const statusBaru =
          dataPengajuan.status ||
          (isCancelled ? 'awaiting_refund' : 'confirmed');
        setDaftarPengajuan((prev) =>
          prev.map((baris) =>
            baris.id === item.id
              ? {
                  ...baris,
                  status: statusBaru,
                  reservation_number:
                    dataPengajuan.reservation_number || baris.reservation_number,
                  verified_at:
                    dataPengajuan.verified_at || new Date().toISOString(),
                  letter_emailed_at: json.email?.terkirim
                    ? new Date().toISOString()
                    : baris.letter_emailed_at,
                }
              : baris
          )
        );

        if (statusBaru === 'awaiting_refund') {
          setSelectedRefundId(item.id);
          setPesan({
            jenis: 'sukses',
            teks: `Bukti transfer ${item.business_name} diterima. Statusnya kini Menunggu Refund.`,
          });
          return;
        }

        const infoEmail = json.email?.terkirim
          ? ` Surat konfirmasi PDF terkirim ke ${json.email.ke || 'email tenant'}.`
          : ' Verifikasi berhasil, namun pengiriman email surat tertunda (bisa dikirim ulang).';

        setPesan({
          jenis: 'sukses',
          teks: `Pembayaran ${item.business_name} berhasil diverifikasi.${infoEmail}`,
        });
      } else {
        // Tolak bukti transfer memakai RPC resmi reject_payment_proof
        if (!item.latest_proof?.id) {
          throw new Error('Data bukti pembayaran tidak ditemukan untuk ditolak.');
        }

        const supabase = createClient();
        const deadlineBaru = isCancelled ? null : tenggatUlang;

        const { data, error } = await supabase.rpc('reject_payment_proof', {
          p_proof_id: item.latest_proof.id,
          p_reason: alasan.trim(),
          p_resubmit_deadline: deadlineBaru,
        });

        if (error) throw error;

        const statusBaru =
          data?.status || (isCancelled ? 'cancelled' : 'awaiting_payment');

        setDaftarPengajuan((prev) =>
          prev.map((baris) =>
            baris.id === item.id
              ? {
                  ...baris,
                  status: statusBaru,
                  payment_deadline: deadlineBaru,
                }
              : baris
          )
        );
        setPesan({
          jenis: 'sukses',
          teks:
            statusBaru === 'cancelled'
              ? `Bukti transfer ${item.business_name} ditolak. Pengajuannya dibatalkan.`
              : `Bukti transfer ${item.business_name} ditolak. Tenant diminta mengunggah ulang sebelum ${formatTanggalJam(deadlineBaru)}.`,
        });
      }
    } catch (err) {
      setPesan(
        buatGalat(
          keputusan === 'approve'
            ? 'Pembayaran gagal diverifikasi'
            : 'Bukti transfer gagal ditolak',
          err
        )
      );
    } finally {
      setSedangProsesBayar(false);
    }
  }

  async function handleKirimUlangSurat() {
    if (!itemPayAktif || !bisaVerifikasi) return;

    setSedangKirimUlangSurat(true);
    setPesan(null);

    try {
      const res = await fetch(
        `/api/letters/${itemPayAktif.id}/resend`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(
          json?.error || json?.message || 'Gagal mengirim ulang surat.'
        );
      }

      setDaftarPengajuan((prev) =>
        prev.map((item) =>
          item.id === itemPayAktif.id
            ? { ...item, letter_emailed_at: new Date().toISOString() }
            : item
        )
      );
      setPesan({
        jenis: 'sukses',
        teks: `Surat konfirmasi berhasil dikirim ulang ke ${
          json.ke || 'email tenant'
        }.`,
      });
    } catch (err) {
      setPesan(buatGalat('Surat gagal dikirim ulang', err));
    } finally {
      setSedangKirimUlangSurat(false);
    }
  }

  async function handleBatalkanReservasi(alasan) {
    if (!dialogBatal || !isKetua || sedangProsesBayar) return;
    const { item: target } = dialogBatal;

    setSedangProsesBayar(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('cancel_reservation', {
        p_application_id: target.id,
        p_reason: alasan,
      });

      if (error) throw error;

      setDaftarPengajuan((prev) =>
        prev.filter((item) => item.id !== target.id)
      );
      setDialogBatal(null);
      setPesan({
        jenis: 'sukses',
        teks: `Reservasi ${target.business_name} dibatalkan. Booth ${
          target.booths?.code || '-'
        } ${target.is_reopened_slot ? 'sekarang Ditutup' : 'kembali Tersedia'}.`,
      });
    } catch (err) {
      setPesan(buatGalat('Reservasi gagal dibatalkan', err));
    } finally {
      setSedangProsesBayar(false);
    }
  }

  // =========================================================================
  // LOGIKA MODAL K16: TANDAI TENANT MENGUNDURKAN DIRI (KHUSUS KETUA)
  // =========================================================================
  function bukaModalMundur() {
    setCatatanMundur('');
    setPesan(null);
    setModalMundurTerbuka(true);
  }

  async function handleKonfirmasiMundur(e) {
    e.preventDefault();
    if (!itemPayAktif || !isKetua) return;

    const catatanBersih = catatanMundur.trim();
    if (!catatanBersih) {
      setPesan(
        buatGalat(
          'Pengunduran diri belum bisa dicatat',
          'Catatan kronologi pengunduran diri wajib diisi.'
        )
      );
      return;
    }

    setSedangProsesMundur(true);
    setPesan(null);

    try {
      const supabase = createClient();

      // Panggil RPC resmi sesuai kontrak data bagian 9.10
      const { error: errRpc } = await supabase.rpc('mark_resigned', {
        p_application_id: itemPayAktif.id,
        p_reason: catatanBersih,
      });

      if (errRpc) throw errRpc;

      setDaftarPengajuan((prev) =>
        prev.filter((item) => item.id !== itemPayAktif.id)
      );
      setModalMundurTerbuka(false);
      setCatatanMundur('');
      setPesan({
        jenis: 'sukses',
        teks: `${itemPayAktif.business_name} (Booth ${
          itemPayAktif.booths?.code || '-'
        }) berhasil ditandai mengundurkan diri.`,
      });
    } catch (err) {
      setPesan(buatGalat('Pengunduran diri gagal dicatat', err));
    } finally {
      setSedangProsesMundur(false);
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
          className="min-h-screen text-[#F3EFEA] p-6 md:px-8 md:pb-8 md:pt-7"
        >
          <div className="max-w-[1320px] mx-auto space-y-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
                <span>
                  {isKetua ? 'KETUA ACARA' : 'PANITIA'} · {acara.name}
                </span>
                <span className="w-7 h-[1px] bg-[#463F35]" />
              </div>

              <h1 className="text-[32px] font-extrabold tracking-tight text-[#F7F4EF] leading-none">
                Refund
              </h1>

              <p className="text-xs text-[#8C857B] pt-1">
                {ringkasanRefund.perluVerifikasi > 0 &&
                  `${ringkasanRefund.perluVerifikasi} perlu verifikasi · `}
                {ringkasanRefund.menunggu} menunggu refund ·{' '}
                {ringkasanRefund.selesai} selesai · total{' '}
                {formatRupiah(ringkasanRefund.totalNominal)}
              </p>
            </div>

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

            {pesan?.jenis === 'sukses' && (
              <div
                role="status"
                className="p-3.5 rounded-2xl text-xs border bg-[#16261E] border-[#264D39] text-[#A8E6C3]"
              >
                {pesan.teks}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-[#181715] rounded-2xl border border-[#2A2825] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#262422] text-[11px] font-medium text-[#9D968C]">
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
                            className="py-12 text-center text-[#9D968C]"
                          >
                            Tidak ada pembayaran yang perlu diverifikasi atau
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
                                {formatRupiah(item.nominal_tagihan)}
                              </td>
                              <td className="py-4 px-3 whitespace-nowrap">
                                {item.status === 'payment_review' ? (
                                  <span className="text-[#9D968C]">
                                    Setelah diverifikasi
                                  </span>
                                ) : adaRekening ? (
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
                                {item.status === 'payment_review' ? (
                                  <span className="px-2.5 py-1 rounded-full bg-[#1B2234] border border-[#293552] text-[11px] font-medium text-[#7FA6F7]">
                                    Perlu Verifikasi
                                  </span>
                                ) : item.status === 'refunded' ? (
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

              <div className="lg:col-span-5 bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-5">
                <h2 className="text-base font-bold text-[#F5F2EC]">
                  {itemRefundAktif?.status === 'payment_review'
                    ? 'Verifikasi bukti transfer'
                    : 'Tandai refund selesai'}
                </h2>

                {!itemRefundAktif ? (
                  <p className="text-xs text-[#9D968C] py-6 text-center">
                    Pilih salah satu tenant di tabel sebelah kiri.
                  </p>
                ) : itemRefundAktif.status === 'payment_review' ? (
                  <>
                    <p className="text-xs text-[#9D968C]">
                      <span className="font-bold text-[#F5F2EC]">
                        {itemRefundAktif.business_name} ·{' '}
                        {itemRefundAktif.booths?.code || '-'}
                      </span>{' '}
                      · tagihan {formatRupiah(itemRefundAktif.nominal_tagihan)}
                    </p>
                    <PanelVerifikasiBukti
                      key={`${itemRefundAktif.id}-${itemRefundAktif.latest_proof?.id || ''}`}
                      item={itemRefundAktif}
                      acara={acara}
                      waktuServer={waktuServer}
                      bisaVerifikasi={bisaVerifikasi}
                      sedangProses={sedangProsesBayar}
                      onKeputusan={handleVerifikasiPembayaran}
                      onGalat={setPesan}
                    />
                  </>
                ) : (
                  <>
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
                          {formatRupiah(itemRefundAktif.nominal_tagihan)}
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
                    ) : isKetua ? (
                      <>
                        <label className="block rounded-xl bg-[#1F1C18] border border-dashed border-[#4D4438] hover:border-[#786956] p-6 text-center cursor-pointer transition space-y-1.5">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,application/pdf"
                            disabled={sedangProsesRefund}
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
                          <p className="text-[11px] text-[#9D968C]">
                            PNG, JPG, atau PDF (maks. 5 MB)
                          </p>
                        </label>

                        <button
                          type="button"
                          disabled={
                            sedangProsesRefund ||
                            !rekeningLengkap ||
                            !fileBuktiRefund
                          }
                          onClick={bukaModalRefund}
                          className="w-full py-3 px-4 rounded-xl bg-[#A3D9BE] text-[#13241B] text-xs font-bold hover:opacity-90 disabled:opacity-40 transition"
                        >
                          {sedangProsesRefund
                            ? 'Menyimpan bukti refund...'
                            : 'Tandai Refund Selesai'}
                        </button>
                      </>
                    ) : (
                      <div className="rounded-xl bg-[#1D1C1A] border border-[#2A2825] p-4 text-xs text-[#9D968C]">
                        Pengembalian dana (refund) hanya dapat diproses oleh
                        Ketua Acara.
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
        {modalRefund && itemRefundAktif && (
          <DialogKonfirmasi
            judul="Tandai refund selesai?"
            isi={
              <>
                <p>
                  Pastikan {formatRupiah(itemRefundAktif.nominal_tagihan)} sudah
                  ditransfer ke {itemRefundAktif.refund_bank}{' '}
                  {itemRefundAktif.refund_account_no} a.n.{' '}
                  {itemRefundAktif.refund_account_name}.
                </p>
                <p>
                  {itemRefundAktif.business_name} akan melihat status Refund
                  Selesai. Tindakan ini tidak dapat dibatalkan.
                </p>
              </>
            }
            labelKonfirmasi="Tandai selesai"
            berbahaya
            memproses={sedangProsesRefund}
            onBatal={() => setModalRefund(false)}
            onKonfirmasi={handleTandaiRefundSelesai}
          />
        )}
        <PopupGalat pesan={pesan} onTutup={() => setPesan(null)} />
      </KetuaLayout>
    );
  }

  // =========================================================================
  // RENDER TAMPILAN PEMBAYARAN NORMAL (ACARA AKTIF / SELESAI)
  // =========================================================================
  const totalMasuk = daftarPengajuan
    .filter((a) => a.status === 'confirmed')
    .reduce((acc, a) => acc + Number(a.nominal_tagihan || 0), 0);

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
          {/* Header Halaman + Filter Tabs */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
                <span>
                  {isKetua ? 'KETUA ACARA' : 'PANITIA VERIFIKASI'} ·{' '}
                  {acara.name}
                </span>
                <span className="w-7 h-[1px] bg-[#463F35]" />
              </div>
              <h1 className="text-[32px] font-extrabold tracking-tight text-[#F7F4EF] leading-none">
                Pembayaran
              </h1>
              <p className="text-xs text-[#8C857B] pt-1">
                Total terkonfirmasi: {formatRupiah(totalMasuk)}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { id: 'semua', label: `Semua (${jumlahPerTab.semua})` },
                {
                  id: 'payment_review',
                  label: `Perlu Verifikasi (${jumlahPerTab.payment_review})`,
                },
                {
                  id: 'awaiting_payment',
                  label: `Menunggu Bayar (${jumlahPerTab.awaiting_payment})`,
                },
                {
                  id: 'confirmed',
                  label: `Terkonfirmasi (${jumlahPerTab.confirmed})`,
                },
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

          {pesan?.jenis === 'sukses' && (
            <div
              role="status"
              className="p-3.5 rounded-2xl text-xs border bg-[#16261E] border-[#264D39] text-[#A8E6C3]"
            >
              {pesan.teks}
            </div>
          )}

          {/* Grid Utama 2 Kolom */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* KOLOM KIRI: Daftar Pembayaran */}
            <div className="lg:col-span-5 bg-[#181715] rounded-2xl border border-[#2A2825] overflow-hidden">
              <div className="divide-y divide-[#23211F]">
                {daftarPembayaranNormal.length === 0 ? (
                  <div className="py-12 px-6 text-center text-xs text-[#9D968C]">
                    Belum ada data pembayaran pada kategori ini.
                  </div>
                ) : (
                  daftarPembayaranNormal.map((item) => {
                    const aktif = item.id === itemPayAktif?.id;
                    const isExpired =
                      item.status === 'awaiting_payment' &&
                      item.payment_deadline &&
                      new Date(item.payment_deadline) < new Date();

                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          setSelectedPayId(item.id);
                          setPesan(null);
                        }}
                        className={`p-5 cursor-pointer transition space-y-2 ${
                          aktif
                            ? 'bg-[#221F1A] border-l-2 border-l-[#E5D5BC]'
                            : 'hover:bg-[#1D1B19]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-[#F5F2EC]">
                              {item.business_name}
                            </p>
                            <p className="text-xs text-[#9D968C] mt-0.5">
                              {item.booths?.code || '-'} ·{' '}
                              {formatRupiah(item.nominal_tagihan)}
                            </p>
                          </div>

                          {item.status === 'confirmed' ? (
                            <span className="px-2.5 py-1 rounded-full bg-[#17281F] border border-[#244433] text-[11px] font-medium text-[#7ED9A4] shrink-0">
                              Terkonfirmasi
                            </span>
                          ) : item.status === 'payment_review' ? (
                            <span className="px-2.5 py-1 rounded-full bg-[#1B2234] border border-[#293552] text-[11px] font-medium text-[#7FA6F7] shrink-0">
                              Perlu Verifikasi
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full bg-[#2C2316] border border-[#523F22] text-[11px] font-medium text-[#E8C587] shrink-0">
                              Menunggu Bayar
                            </span>
                          )}
                        </div>

                        {item.status === 'payment_review' &&
                          item.latest_proof?.uploaded_at && (
                            <p className="text-[11px] text-[#9D968C]">
                              Diunggah{' '}
                              {formatTanggalJam(item.latest_proof.uploaded_at)}
                            </p>
                          )}

                        {isExpired && (
                          <div className="pt-1 space-y-2">
                            <p className="text-[11px] text-[#E08484]">
                              ⚠ Tenggat pembayaran terlewati.
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* KOLOM KANAN: Detail Pembayaran & Aksi */}
            <div className="lg:col-span-7 bg-[#181715] rounded-2xl border border-[#2A2825] p-6">
              {!itemPayAktif ? (
                <div className="py-16 text-center text-xs text-[#9D968C]">
                  Pilih salah satu tenant di sebelah kiri untuk melihat detail
                  pembayaran.
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Header Detail Tenant */}
                  <div className="pb-4 border-b border-[#252320] flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-extrabold text-[#F7F4EF]">
                        {itemPayAktif.business_name} · Booth{' '}
                        {itemPayAktif.booths?.code || '-'}
                      </h2>
                      <p className="text-xs text-[#8C857B] mt-0.5">
                        Tagihan {formatRupiah(itemPayAktif.nominal_tagihan)} ·
                        Diajukan {formatTanggalJam(itemPayAktif.created_at)}
                      </p>
                    </div>
                    {itemPayAktif.reservation_number && (
                      <span className="px-3 py-1 rounded-lg bg-[#23211E] border border-[#34312C] text-[11px] font-mono font-bold text-[#E5D5BC]">
                        {itemPayAktif.reservation_number}
                      </span>
                    )}
                  </div>

                  {/* KONDISI 1: PERLU VERIFIKASI (payment_review) */}
                  {itemPayAktif.status === 'payment_review' && (
                    <PanelVerifikasiBukti
                      key={`${itemPayAktif.id}-${itemPayAktif.latest_proof?.id || ''}`}
                      item={itemPayAktif}
                      acara={acara}
                      waktuServer={waktuServer}
                      bisaVerifikasi={bisaVerifikasi}
                      sedangProses={sedangProsesBayar}
                      onKeputusan={handleVerifikasiPembayaran}
                      onGalat={setPesan}
                    />
                  )}

                  {/* KONDISI 2: MENUNGGU BAYAR (awaiting_payment) */}
                  {itemPayAktif.status === 'awaiting_payment' && (
                    <div className="space-y-4">
                      <div className="p-4 rounded-xl bg-[#131312] border border-[#282623] space-y-1.5 text-xs">
                        <p className="font-bold text-[#E8C587]">
                          Menunggu tenant mengunggah bukti transfer
                        </p>
                        <p className="text-[#8C857B]">
                          Batas waktu pembayaran:{' '}
                          {formatTanggalJam(itemPayAktif.payment_deadline)}
                        </p>
                        {itemPayAktif.latest_proof?.status === 'rejected' &&
                          itemPayAktif.latest_proof?.rejected_reason && (
                            <p className="text-[#E08484] pt-1">
                              Bukti sebelumnya ditolak:{' '}
                              {itemPayAktif.latest_proof.rejected_reason}
                            </p>
                          )}
                      </div>

                      {isKetua && (
                        <button
                          type="button"
                          disabled={sedangProsesBayar}
                          onClick={() =>
                            setDialogBatal({
                              item: itemPayAktif,
                              lewatTenggat: lewatTenggatBayar(itemPayAktif),
                            })
                          }
                          className="px-4 py-2.5 rounded-xl bg-[#2A1717] border border-[#592729] text-xs font-bold text-[#F2A0A0] hover:bg-[#381C1E] transition"
                        >
                          Batalkan reservasi
                        </button>
                      )}
                    </div>
                  )}

                  {/* KONDISI 3: TERKONFIRMASI (confirmed) */}
                  {itemPayAktif.status === 'confirmed' && (
                    <div className="space-y-4">
                      <div className="p-4 rounded-xl bg-[#14231B] border border-[#244433] space-y-2 text-xs">
                        <p className="font-bold text-[#8CE0B5]">
                          Pembayaran telah terverifikasi lunas
                        </p>
                        <p className="text-[#98CBB0]">
                          Booth{' '}
                          <span className="font-bold">
                            {itemPayAktif.booths?.code || '-'}
                          </span>{' '}
                          resmi ditempati oleh{' '}
                          <span className="font-bold">
                            {itemPayAktif.business_name}
                          </span>
                          .
                        </p>

                        {/* Aksi Surat Konfirmasi PDF (Bisa diakses Ketua & Panitia Verifikasi) */}
                        <div className="pt-2 flex flex-wrap items-center gap-2.5">
                          <a
                            href={`/api/letters/${itemPayAktif.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3.5 py-2 rounded-xl bg-[#1C3327] border border-[#2F5943] text-[11px] font-bold text-[#B6F0D1] hover:bg-[#234031] transition"
                          >
                            Lihat Surat Konfirmasi (PDF)
                          </a>
                          <button
                            type="button"
                            disabled={sedangKirimUlangSurat}
                            onClick={handleKirimUlangSurat}
                            className="px-3.5 py-2 rounded-xl bg-[#1A2921] border border-[#2A4738] text-[11px] font-semibold text-[#98CBB0] hover:text-white disabled:opacity-50 transition"
                          >
                            {sedangKirimUlangSurat
                              ? 'Mengirim ulang...'
                              : 'Kirim ulang email surat'}
                          </button>
                        </div>
                      </div>

                      {isKetua && (
                        <div className="p-4 rounded-xl bg-[#131312] border border-[#262422] flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5 text-xs">
                            <p className="font-bold text-[#E8E3DA]">
                              Tenant membatalkan keikutsertaan?
                            </p>
                            <p className="text-[11px] text-[#8C857B]">
                              Tandai mengundurkan diri jika tenant mengabari
                              panitia bahwa ia mundur.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={bukaModalMundur}
                            className="px-4 py-2 rounded-xl bg-[#2B1718] border border-[#592729] text-xs font-bold text-[#F2A0A0] hover:bg-[#381C1E] transition"
                          >
                            Tandai mengundurkan diri
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* MODAL K16: TANDAI TENANT MENGUNDURKAN DIRI (KHUSUS KETUA)           */}
      {/* =================================================================== */}
      {modalMundurTerbuka && itemPayAktif && (
        <BingkaiDialog
          idJudul="judul-mundur"
          onTutup={() => setModalMundurTerbuka(false)}
          terkunci={sedangProsesMundur}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#1D1B18] border border-[#34302B] p-6 shadow-2xl space-y-5">
            {/* Ikon Peringatan Segitiga Merah */}
            <div className="w-9 h-9 rounded-xl bg-[#311A1B] border border-[#5E2A2C] flex items-center justify-center text-[#E87A7A]">
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </div>

            {/* Judul & Deskripsi */}
            <div className="space-y-2">
              <h3
                id="judul-mundur"
                className="text-xl font-extrabold text-[#F7F4EF] leading-snug"
              >
                Tandai {itemPayAktif.business_name} mengundurkan diri?
              </h3>
              <p className="text-xs text-[#A8A095] leading-relaxed">
                Reservasi{' '}
                <span className="font-bold text-[#E8E3DA]">
                  {itemPayAktif.booths?.code || 'Booth'}
                </span>{' '}
                berstatus Terkonfirmasi. Tenant mengabari panitia bahwa ia
                mundur. Sesuai ketentuan, tidak ada pengembalian dana.
              </p>
            </div>

            <form onSubmit={handleKonfirmasiMundur} className="space-y-4">
              {/* Catatan (Wajib) */}
              <div className="space-y-2">
                <label htmlFor="pembayaran-catatan" className="block text-xs font-bold text-[#E8E3DA]">
                  Catatan (wajib)
                </label>
                <textarea
                  id="pembayaran-catatan"
                  rows={3}
                  required
                  value={catatanMundur}
                  onChange={(e) => setCatatanMundur(e.target.value)}
                  placeholder="Contoh: Tenant mengabari lewat WhatsApp 1 Mar 2027: tidak bisa ikut karena urusan keluarga."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#131210] border border-[#2E2B27] text-xs text-[#F3EFEA] placeholder-[#6B655D] leading-relaxed focus:outline-none focus:border-[#E5D5BC] resize-none"
                />
              </div>

              {/* Info Otomatis Ketersediaan Booth (Sebelum H-1 vs Mulai H-1) */}
              <p className="text-[11px] text-[#8E877D] leading-relaxed">
                {infoJadwalHMin1.sudahMasukHMin1 ? (
                  <>
                    Acara sudah memasuki masa H-1 ({infoJadwalHMin1.tanggalHMin1}
                    ), sehingga booth{' '}
                    <span className="font-semibold text-[#D6D0C7]">
                      {itemPayAktif.booths?.code || 'ini'}
                    </span>{' '}
                    tetap <span className="font-semibold">Ditutup</span>.
                  </>
                ) : (
                  <>
                    Pendaftaran sudah tutup, tapi acara belum H-1, jadi{' '}
                    <span className="font-semibold text-[#D6D0C7]">
                      {itemPayAktif.booths?.code || 'booth'}
                    </span>{' '}
                    dibuka lagi khusus untuk pengajuan baru sampai{' '}
                    <span className="font-semibold text-[#D6D0C7]">
                      {infoJadwalHMin1.batasBukaKembali}
                    </span>
                    . Kalau ditandai mulai H-1 ({infoJadwalHMin1.tanggalHMin1}),
                    booth tetap Ditutup.
                  </>
                )}
              </p>

              {/* Tombol Batal & Tandai Mengundurkan Diri */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={sedangProsesMundur}
                  onClick={() => setModalMundurTerbuka(false)}
                  className="py-2.5 px-4 rounded-xl bg-[#272420] border border-[#36322D] text-xs font-bold text-[#D6D0C7] hover:bg-[#312D28] transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={sedangProsesMundur || !catatanMundur.trim()}
                  className="py-2.5 px-4 rounded-xl bg-[#D96B6B] text-[#1D0F0F] text-xs font-extrabold hover:opacity-90 disabled:opacity-40 transition"
                >
                  {sedangProsesMundur
                    ? 'Memproses...'
                    : 'Tandai mengundurkan diri'}
                </button>
              </div>
            </form>
          </div>
        </BingkaiDialog>
      )}

      {dialogBatal && (
        <DialogBatalReservasi
          pengajuan={dialogBatal.item}
          lewatTenggat={dialogBatal.lewatTenggat}
          memproses={sedangProsesBayar}
          onBatal={() => setDialogBatal(null)}
          onKonfirmasi={handleBatalkanReservasi}
        />
      )}
      <PopupGalat pesan={pesan} onTutup={() => setPesan(null)} />
    </KetuaLayout>
  );
}