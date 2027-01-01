import { useEffect, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import { warnaBooth } from '../../../../components/ketua/PratinjauBooth';
import PopupGalat from '../../../../components/ketua/PopupGalat';
import { tampilkanGalat } from '../../../../components/ketua/pesanGalat';
import BingkaiDialog from '../../../../components/ketua/BingkaiDialog';
import { formatRentangTanggal } from '../../../../components/ketua/format';
import {
  denahReducer,
  buatStateAwalDenah,
  validasiBooths,
  bacaUkuranBooth,
  bacaHargaBooth,
  idSementara,
} from '../../../../components/ketua/denahReducer';
import { dataWajib } from '@/lib/supabase/hasil';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';
import { BUCKET, PATH, linkPublik, cekFile } from '@/lib/storage';
import { FASILITAS, labelFasilitas } from '@/lib/label';

const ModalBooth3D = dynamic(
  () => import('../../../../components/ketua/ModalBooth3D'),
  { ssr: false }
);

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
    console.error('[denah] Gagal memuat profil:', errProfil);
  }
  dataWajib({ error: errAcaraSaya }, 'keanggotaan acara');

  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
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

  if (!member || (member.role !== 'ketua' && !member.can_edit_map)) {
    return {
      redirect: {
        destination: `/ketua/acara/${acara.slug || acara.id}`,
        permanent: false,
      },
    };
  }

  const STATUS_MENUNGGU = ['submitted'];
  const STATUS_DISETUJUI = ['awaiting_payment', 'payment_review', 'confirmed'];

  // RLS hanya mengizinkan Ketua dan panitia verifikasi membaca pengajuan.
  const bolehBacaPengajuan =
    member.role === 'ketua' || Boolean(member.can_verify_payment);

  // Panitia Denah tetap perlu tahu booth mana yang terkunci, jadi mereka memakai
  // RPC booth_lock_status yang hanya memberi status dan jumlah, tanpa nama pengaju.
  const KOSONG = { data: [], error: null };

  // 1. Ambil booths, pengajuan aktif, dan view publik
  const [
    { data: booths, error: errBooths },
    { data: pengajuanAktif, error: errPengajuan },
    { data: kunciBooth, error: errKunci },
    { data: statusBoothPublik, error: errStatusPublik },
  ] =
    await Promise.all([
      supabase
        .from('booths')
        .select('*')
        .eq('event_id', acara.id)
        .order('code', { ascending: true }),
      bolehBacaPengajuan
        ? supabase
            .from('applications')
            .select('id, booth_id, status, business_name, created_at')
            .eq('event_id', acara.id)
            .in('status', [...STATUS_MENUNGGU, ...STATUS_DISETUJUI])
        : KOSONG,
      bolehBacaPengajuan
        ? KOSONG
        : supabase.rpc('booth_lock_status', { p_event_id: acara.id }),
      supabase
        .from('public_booth_status')
        .select('*')
        .eq('event_id', acara.id),
    ]);

  dataWajib({ error: errBooths }, 'booth');
  if (errPengajuan) {
    console.error('[denah] Gagal memuat pengajuan:', errPengajuan);
  }
  if (errKunci) {
    console.error('[denah] Gagal memuat status kunci booth:', errKunci);
  }
  if (errStatusPublik) {
    console.error('[denah] Gagal memuat public_booth_status:', errStatusPublik);
  }

  const galatStatusBooth = Boolean(errPengajuan || errKunci || errStatusPublik);

  const kunciPerBooth = new Map(
    (kunciBooth || []).map((k) => [k.booth_id, k])
  );

  const publicStatusMap = new Map();
  (statusBoothPublik || []).forEach((item) => {
    const key = item.booth_id || item.id;
    if (key) publicStatusMap.set(key, item);
    if (item.code) publicStatusMap.set(item.code, item);
  });

  // 2. Susun daftar moderasi booth terisi (Kontrak Data Bagian 9.6: tabel `booth_designs`, kolom `sign_text`)
  const confirmedApps = (pengajuanAktif || []).filter(
    (a) => a.status === 'confirmed'
  );
  const confirmedAppIds = confirmedApps.map((a) => a.id);

  let kustomisasiMap = {};
  if (confirmedAppIds.length > 0) {
    const { data: kustomisasiList, error: errKustomisasi } = await supabase
      .from('booth_designs')
      .select('*')
      .in('application_id', confirmedAppIds);

    if (errKustomisasi) {
      console.error('[denah] Gagal memuat booth_designs:', errKustomisasi);
    }

    (kustomisasiList || []).forEach((k) => {
      kustomisasiMap[k.application_id] = k;
    });
  }

  const confirmedByBoothId = new Map();
  confirmedApps.forEach((app) => {
    if (app.booth_id) confirmedByBoothId.set(app.booth_id, app);
  });

  const boothTerisiAwal = (booths || [])
    .map((booth) => {
      const app = confirmedByBoothId.get(booth.id);
      const pub =
        publicStatusMap.get(booth.id) || publicStatusMap.get(booth.code);

      if (!app && (!pub || pub.status !== 'filled')) {
        return null;
      }

      const kustom = app ? kustomisasiMap[app.id] || null : null;
      const businessName =
        app?.business_name || pub?.business_name || 'Tenant';

      return {
        application_id: app?.id || booth.id,
        booth_id: booth.id,
        booth_code: booth.code,
        business_name: businessName,
        template: kustom?.template || pub?.design_template || 'tenda',
        color: kustom?.color || pub?.design_color || '#C9A97A',
        signboard_text:
          kustom?.sign_text ||
          pub?.design_sign_text ||
          businessName.toUpperCase(),
        logo_url: kustom?.logo_path
          ? linkPublik(supabase, BUCKET.BOOTH_ASSETS, kustom.logo_path)
          : pub?.design_logo_path
            ? linkPublik(supabase, BUCKET.BOOTH_ASSETS, pub.design_logo_path)
            : null,
        updated_at:
          kustom?.updated_at ||
          kunciPerBooth.get(booth.id)?.design_updated_at ||
          null,
        has_customization: Boolean(
          kustom ||
            pub?.design_template ||
            pub?.design_color ||
            pub?.design_logo_path ||
            pub?.design_sign_text
        ),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.booth_code.localeCompare(b.booth_code));

  // 3. Petakan pengajuan menunggu & tenant terisi per booth
  const daftarMenungguPerBooth = {};
  const infoTenantFiksPerBooth = {};

  (pengajuanAktif || []).forEach((a) => {
    if (!a.booth_id) return;
    if (STATUS_MENUNGGU.includes(a.status)) {
      if (!daftarMenungguPerBooth[a.booth_id]) {
        daftarMenungguPerBooth[a.booth_id] = [];
      }
      daftarMenungguPerBooth[a.booth_id].push({
        id: a.id,
        business_name: a.business_name || 'Calon Tenant',
        status: a.status,
      });
    } else if (STATUS_DISETUJUI.includes(a.status)) {
      infoTenantFiksPerBooth[a.booth_id] = {
        id: a.id,
        business_name:
          a.business_name ||
          publicStatusMap.get(a.booth_id)?.business_name ||
          'Tenant Terisi',
        status: a.status,
      };
    }
  });

  let totalPengajuanTersimpan = 0;

  const boothsDenganKunci = (booths || []).map((b) => {
    const pub = publicStatusMap.get(b.id) || publicStatusMap.get(b.code) || null;
    const pengajuanBooth = daftarMenungguPerBooth[b.id] || [];
    let tenantFiks = infoTenantFiksPerBooth[b.id] || null;

    // Booth Ditutup tidak punya pengajuan aktif, jadi statusnya dari view publik.
    const statusBooth = kunciPerBooth.get(b.id)?.status || pub?.status;
    if (!tenantFiks && ['filled', 'booked', 'closed'].includes(statusBooth)) {
      tenantFiks = {
        id: b.id,
        business_name:
          pub?.business_name ||
          (statusBooth === 'closed' ? 'Booth ditutup' : 'Tenant Terisi'),
        status: { filled: 'confirmed', booked: 'awaiting_payment' }[statusBooth] ||
          'closed',
      };
    }

    const jumlahMenunggu =
      kunciPerBooth.get(b.id)?.pending_count ?? pengajuanBooth.length;
    totalPengajuanTersimpan +=
      jumlahMenunggu + (tenantFiks && tenantFiks.status !== 'closed' ? 1 : 0);
    const sudahTerisi = Boolean(tenantFiks);

    return {
      ...b,
      pending_count: jumlahMenunggu,
      pending_apps: pengajuanBooth,
      is_booked: sudahTerisi,
      tenant_info: tenantFiks,
      locked: jumlahMenunggu > 0 || sudahTerisi,
    };
  });

  const urlGambarDenah = acara.map_image_path
    ? linkPublik(supabase, BUCKET.DENAH, acara.map_image_path)
    : null;

  return {
    props: {
      acara,
      acaraSaya: acaraSaya || [],
      member,
      profil: {
        id: profil?.id || userId,
        full_name: profil?.full_name || 'Panitia',
        phone_wa: profil?.phone_wa || '',
        email: claims.email || '',
      },
      boothsAwal: boothsDenganKunci,
      boothTerisiAwal,
      urlGambarDenah,
      totalPengajuanTersimpan,
      galatStatusBooth,
    },
  };
}

function formatWaktuRelatif(dateStr) {
  if (!dateStr) return 'Belum diubah';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return 'Belum diubah';

  const selisihDetik = Math.floor((Date.now() - date.getTime()) / 1000);
  if (selisihDetik < 60) return 'Diubah baru saja';
  const selisihMenit = Math.floor(selisihDetik / 60);
  if (selisihMenit < 60) return `Diubah ${selisihMenit} mnt lalu`;
  const selisihJam = Math.floor(selisihMenit / 60);
  if (selisihJam < 24) return `Diubah ${selisihJam} jam lalu`;
  const selisihHari = Math.floor(selisihJam / 24);
  if (selisihHari === 1) return 'Diubah kemarin';
  return `Diubah ${selisihHari} hari lalu`;
}

function PratinjauBoothIsometrik({
  template = 'tenda',
  warna = '#C9A97A',
  logoUrl,
  kodeBooth,
}) {
  const isAtapDatar = template === 'meja' || template === 'gerobak';

  return (
    <div className="relative w-full h-40 rounded-xl bg-[#1F1E1B] border border-[#2C2A26] flex items-center justify-center overflow-hidden">
      {kodeBooth && (
        <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#141312] border border-[#36322C] text-[10px] font-extrabold text-[#F3EFEA]">
          {kodeBooth}
        </span>
      )}

      <svg
        className="w-28 h-28 drop-shadow-[0_10px_14px_rgba(0,0,0,0.45)]"
        viewBox="0 0 140 140"
        fill="none"
      >
        <polygon
          points="70,118 112,99 70,80 28,99"
          fill="#000000"
          fillOpacity="0.35"
        />
        <polygon
          points="34,54 70,38 70,78 34,94"
          fill="#BDB5A8"
          stroke="#2C2926"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <polygon
          points="106,54 70,38 70,78 106,94"
          fill="#CFC7BA"
          stroke="#2C2926"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <polygon
          points="34,54 70,70 70,110 34,94"
          fill="#E5DFD5"
          stroke="#2C2926"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <polygon
          points="106,54 70,70 70,110 106,94"
          fill="#D8D0C3"
          stroke="#2C2926"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />

        {isAtapDatar ? (
          <g>
            <polygon
              points="70,36 108,53 70,70 32,53"
              fill={warna}
              stroke="#2C2926"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <polygon
              points="70,36 70,70 32,53"
              fill="#FFFFFF"
              fillOpacity="0.1"
            />
          </g>
        ) : (
          <g>
            <polygon
              points="70,22 32,53 70,38"
              fill={warna}
              stroke="#2C2926"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <polygon
              points="70,22 108,53 70,38"
              fill={warna}
              stroke="#2C2926"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <polygon
              points="70,22 32,53 70,70"
              fill={warna}
              stroke="#2C2926"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <polygon
              points="70,22 32,53 70,70"
              fill="#FFFFFF"
              fillOpacity="0.16"
            />
            <polygon
              points="70,22 108,53 70,70"
              fill={warna}
              stroke="#2C2926"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <polygon
              points="70,22 108,53 70,70"
              fill="#000000"
              fillOpacity="0.14"
            />
          </g>
        )}
      </svg>

      {logoUrl && (
        <img
          src={logoUrl}
          alt="Logo tenant"
          className="absolute bottom-2.5 right-2.5 w-7 h-7 rounded-md object-cover bg-[#181715] border border-[#34312C]"
        />
      )}
    </div>
  );
}

export default function DenahPage({
  acara: acaraAwal,
  acaraSaya,
  member,
  profil,
  boothsAwal,
  boothTerisiAwal = [],
  urlGambarDenah: urlAwal,
  totalPengajuanTersimpan = 0,
  galatStatusBooth = false,
}) {
  const router = useRouter();
  const kanvasRef = useRef(null);
  // Versi yang baru saja kita simpan sendiri, dan tanda simpanan sedang berjalan.
  const versiSendiriRef = useRef(0);
  const sedangMenyimpanRef = useRef(false);
  const isKetua = member?.role === 'ketua';

  const [acara, setAcara] = useState(acaraAwal);
  const [urlGambar, setUrlGambar] = useState(urlAwal);
  const [state, dispatch] = useReducer(
    denahReducer,
    boothsAwal,
    buatStateAwalDenah
  );

  const [tabAktif, setTabAktif] = useState('denah');

  // State K15 (Moderasi tampilan booth & Modal 3D)
  const [daftarModerasi, setDaftarModerasi] = useState(boothTerisiAwal);
  const [boothPreview3D, setBoothPreview3D] = useState(null);
  const [boothTargetReset, setBoothTargetReset] = useState(null);
  const [alasanReset, setAlasanReset] = useState('');
  const [sedangResetTampilan, setSedangResetTampilan] = useState(false);

  // State K10
  const [lebarMeter, setLebarMeter] = useState(acaraAwal.area_width_m || 40);
  const [panjangMeter, setPanjangMeter] = useState(
    acaraAwal.area_length_m || 25
  );
  const [ukuranBoothBawaan, setUkuranBoothBawaan] = useState('3 × 3 m');
  const [hargaBawaan, setHargaBawaan] = useState('750000');
  const [fileK10, setFileK10] = useState(null);
  const [pratinjauK10, setPratinjauK10] = useState(null);

  // State Kanvas & Modal
  const [zoom, setZoom] = useState(100);
  const [modalLahan, setModalLahan] = useState(false);
  const [sedangUpload, setSedangUpload] = useState(false);
  const [sedangSimpanLahan, setSedangSimpanLahan] = useState(false);
  const [sedangSimpan, setSedangSimpan] = useState(false);
  const [sedangTerbit, setSedangTerbit] = useState(false);
  const [modalTerbit, setModalTerbit] = useState(false);
  const [pesan, setPesan] = useState(null);
  const [sedangTambahFasilitas, setSedangTambahFasilitas] = useState(false);
  const [fasilitasBaru, setFasilitasBaru] = useState('');

  // State K18
  const [konflikInfo, setKonflikInfo] = useState(null);
  const [modalPerubahan, setModalPerubahan] = useState(false);
  const [boothsTerbaruServer, setBoothsTerbaruServer] = useState([]);
  const [sedangMuatUlang, setSedangMuatUlang] = useState(false);
  // Objek `acaraAwal` lama selama menunggu data segar dari server.
  const [acaraSebelumMuat, setAcaraSebelumMuat] = useState(null);

  // Data segar dari getServerSideProps (termasuk status kunci tiap booth) sudah
  // tiba, jadi isi editor diganti dengan versi server.
  if (acaraSebelumMuat && acaraAwal !== acaraSebelumMuat) {
    setAcaraSebelumMuat(null);
    setAcara(acaraAwal);
    setUrlGambar(urlAwal);
    setDaftarModerasi(boothTerisiAwal);
    setLebarMeter(acaraAwal.area_width_m || 40);
    setPanjangMeter(acaraAwal.area_length_m || 25);
    dispatch({ type: 'RESET_DARI_SERVER', booths: boothsAwal });
    setKonflikInfo(null);
    setModalPerubahan(false);
  }

  const validasi = validasiBooths(state.present);
  const boothTerpilih =
    state.present.find((b) => b.id === state.selectedId) || null;

  const jumlahTersedia = state.present.filter(
    (b) => !b.is_booked && !(b.pending_count > 0)
  ).length;
  const jumlahDiajukan = state.present.filter(
    (b) => !b.is_booked && (b.pending_count || 0) > 0
  ).length;
  // is_booked berarti booth tidak bisa diajukan lagi, apa pun sebabnya. Pembagiannya
  // mengikuti status view publik: Terisi, Dipesan, dan Ditutup.
  const boothTidakTersedia = state.present.filter((b) => b.is_booked);
  const jumlahTerisi = boothTidakTersedia.filter(
    (b) => b.tenant_info?.status === 'confirmed'
  ).length;
  const jumlahDitutup = boothTidakTersedia.filter(
    (b) => b.tenant_info?.status === 'closed'
  ).length;
  const jumlahDipesan =
    boothTidakTersedia.length - jumlahTerisi - jumlahDitutup;

  // Sama seperti save_map: hanya saat Draf dan sebelum persetujuan pertama.
  let alasanLahanTerkunci = '';
  if (acara.first_approved_at) {
    alasanLahanTerkunci = 'Terkunci karena sudah ada pengajuan yang disetujui';
  } else if (acara.status === 'published') {
    alasanLahanTerkunci = 'Kembalikan acara ke Draf dulu untuk mengubahnya';
  } else if (acara.status !== 'draft') {
    alasanLahanTerkunci = 'Acara sudah selesai atau dibatalkan';
  }
  const lahanTerkunci = Boolean(alasanLahanTerkunci);
  const ukuranLahanTerisi = Boolean(acara.area_width_m && acara.area_length_m);

  const pernahTerbit = Boolean(
    acara.status === 'published' ||
      acara.first_published_at ||
      acara.first_approved_at ||
      totalPengajuanTersimpan > 0
  );

  // Sama seperti trigger booths_guard_delete: booth yang sudah tersimpan tidak bisa
  // dihapus sejak acara pertama kali terbit, supaya harganya tidak bisa diakali.
  const hapusTerkunci = Boolean(
    acara.first_published_at &&
      boothTerpilih &&
      !idSementara(boothTerpilih.id)
  );

  const pasanganBertumpuk = [];
  const petaLawanTumpuk = {};

  for (let i = 0; i < state.present.length; i++) {
    for (let j = i + 1; j < state.present.length; j++) {
      const a = state.present[i];
      const b = state.present[j];
      const salingTumpuk =
        a.x_pct < b.x_pct + b.w_pct &&
        a.x_pct + a.w_pct > b.x_pct &&
        a.y_pct < b.y_pct + b.h_pct &&
        a.y_pct + a.h_pct > b.y_pct;
      if (salingTumpuk) {
        pasanganBertumpuk.push([a, b]);
        if (!petaLawanTumpuk[a.id]) petaLawanTumpuk[a.id] = b.code || 'booth lain';
        if (!petaLawanTumpuk[b.id]) petaLawanTumpuk[b.id] = a.code || 'booth lain';
      }
    }
  }

  const totalMasalah =
    pasanganBertumpuk.length +
    validasi.idKeluarBatas.size +
    validasi.idKodeKembar.size;

  const daftarMasalah = [];
  pasanganBertumpuk.forEach(([a, b]) => {
    const [utama, lawan] = b.id === state.selectedId ? [b, a] : [a, b];
    daftarMasalah.push(
      `${utama.code || 'Booth'} bertumpuk dengan ${lawan.code || 'booth lain'}. Geser atau ubah ukuran, atau tekan Urungkan (Ctrl+Z).`
    );
  });
  state.present.forEach((b) => {
    if (validasi.idKeluarBatas.has(b.id)) {
      daftarMasalah.push(`${b.code || 'Booth'} keluar dari batas gambar denah.`);
    }
    if (validasi.idKodeKembar.has(b.id)) {
      daftarMasalah.push(
        `Kode booth "${b.code}" digunakan lebih dari satu kali.`
      );
    }
  });

  useEffect(() => {
    function handleKeyDown(e) {
      if (tabAktif !== 'denah') return;
      if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          dispatch({ type: 'REDO' });
        } else {
          dispatch({ type: 'UNDO' });
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tabAktif]);

  async function periksaVersiTerbaruServer(versiServerHint = null) {
    try {
      const supabase = createClient();
      const { data: ev, error: errVersi } = await supabase
        .from('events')
        .select('map_version')
        .eq('id', acara.id)
        .single();

      if (errVersi) {
        console.error('[denah] Gagal memeriksa versi denah:', errVersi);
        tampilkanGalat(setPesan, 'Versi denah gagal diperiksa', errVersi);
      }

      const versiLokal = acara.map_version ?? 1;
      const versiServer = versiServerHint ?? ev?.map_version ?? versiLokal;

      if (versiServer <= versiLokal) return;

      let namaEditor = 'Rekan tim';
      const { data: rekanLain } = await supabase
        .from('event_members')
        .select('user_id')
        .eq('event_id', acara.id)
        .neq('user_id', profil?.id || '')
        .or('role.eq.ketua,can_edit_map.eq.true')
        .limit(2);

      // Database tidak mencatat siapa penyimpannya, jadi namanya hanya disebut
      // bila tinggal satu orang yang mungkin.
      const rekanId =
        rekanLain?.length === 1 ? rekanLain[0].user_id : null;
      if (rekanId) {
        const { data: profilRekan } = await supabase
          .from('profiles')
          .select('full_name')
          .eq('id', rekanId)
          .single();
        if (profilRekan?.full_name) {
          namaEditor = profilRekan.full_name.split(' ')[0];
        }
      }

      const { data: boothsServer, error: errBoothsServer } = await supabase
        .from('booths')
        .select('*')
        .eq('event_id', acara.id)
        .order('code', { ascending: true });

      if (errBoothsServer) {
        console.error('[denah] Gagal memuat ulang booths server:', errBoothsServer);
        tampilkanGalat(
          setPesan,
          'Perubahan rekan tim gagal dimuat',
          errBoothsServer
        );
      }

      setBoothsTerbaruServer(boothsServer || []);
      setKonflikInfo({
        editorName: namaEditor,
        serverVersion: versiServer,
        localVersion: versiLokal,
      });
    } catch (err) {
      tampilkanGalat(setPesan, 'Versi denah gagal diperiksa', err);
      setKonflikInfo((prev) =>
        prev || {
          editorName: 'Rekan tim',
          serverVersion: (acara.map_version ?? 1) + 1,
          localVersion: acara.map_version ?? 1,
        }
      );
    }
  }

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`denah-versi-${acara.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'events',
          filter: `id=eq.${acara.id}`,
        },
        (payload) => {
          const baru = payload.new || {};
          const versiLokal = acara.map_version ?? 1;
          const simpananSendiri =
            baru.map_version === versiSendiriRef.current ||
            (sedangMenyimpanRef.current &&
              baru.map_version === versiLokal + 1);
          if (baru.map_version > versiLokal && !simpananSendiri) {
            periksaVersiTerbaruServer(baru.map_version);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [acara.id, acara.map_version]);

  async function handleMuatVersiTerbaru() {
    setSedangMuatUlang(true);
    setPesan(null);
    setAcaraSebelumMuat(acaraAwal);
    try {
      // Dihitung ulang di server, karena Panitia Denah tidak bisa membaca
      // pengajuan langsung dari browser.
      const berhasil = await router.replace(router.asPath, undefined, {
        scroll: false,
      });
      if (!berhasil) throw new Error('Halaman gagal dimuat ulang.');
    } catch (err) {
      setAcaraSebelumMuat(null);
      tampilkanGalat(setPesan, 'Versi terbaru gagal dimuat', err);
    } finally {
      setSedangMuatUlang(false);
    }
  }

  function hitungRingkasanPerubahan() {
    const mapLokal = new Map(state.present.map((b) => [b.id, b]));
    const mapServer = new Map(boothsTerbaruServer.map((b) => [b.id, b]));
    const daftarDiff = [];

    boothsTerbaruServer.forEach((bs) => {
      const bl = mapLokal.get(bs.id);
      if (!bl) {
        daftarDiff.push(`+ Booth baru ${bs.code} ditambahkan di versi server.`);
      } else if (
        bl.code !== bs.code ||
        Number(bl.x_pct) !== Number(bs.x_pct) ||
        Number(bl.y_pct) !== Number(bs.y_pct) ||
        Number(bl.w_pct) !== Number(bs.w_pct) ||
        Number(bl.h_pct) !== Number(bs.h_pct)
      ) {
        daftarDiff.push(
          `• Booth ${bs.code} diubah posisi/ukurannya (X ${bs.x_pct}%, Y ${bs.y_pct}%).`
        );
      }
    });

    state.present.forEach((bl) => {
      if (!String(bl.id).startsWith('tmp-') && !mapServer.has(bl.id)) {
        daftarDiff.push(`− Booth ${bl.code} dihapus pada versi server.`);
      }
    });

    return daftarDiff;
  }

  // Satu-satunya jalan menyimpan booth, gambar, dan ukuran lahan, supaya izin,
  // kunci denah, dan versinya selalu diperiksa save_map. Nilai yang tidak dikirim
  // dibiarkan apa adanya. Mengembalikan false bila versinya bentrok.
  async function simpanLewatSaveMap(perubahan = {}) {
    const boothsDikirim = state.present;
    const payloadBooths = boothsDikirim.map((b) => ({
      id: idSementara(b.id) ? null : b.id,
      code: b.code.trim(),
      x_pct: b.x_pct,
      y_pct: b.y_pct,
      w_pct: b.w_pct,
      h_pct: b.h_pct,
      price: Math.round(Number(b.price) || 0),
      facilities: b.facilities || [],
    }));

    sedangMenyimpanRef.current = true;
    try {
      const { data, error } = await createClient().rpc('save_map', {
        p_event_id: acara.id,
        p_expected_version: acara.map_version ?? 1,
        p_booths: payloadBooths,
        ...perubahan,
      });

      if (error) {
        // Kode 23505 juga dipakai untuk kode booth duplikat, jadi yang dikenali
        // adalah kalimat dari save_map.
        if (error.message?.toLowerCase().includes('telah diperbarui')) {
          await periksaVersiTerbaruServer();
          return false;
        }
        throw error;
      }

      const versiBaru = data?.map_version ?? (acara.map_version ?? 1) + 1;
      versiSendiriRef.current = versiBaru;

      const kolomBaru = Object.fromEntries(
        Object.entries(perubahan).map(([k, v]) => [k.replace(/^p_/, ''), v])
      );
      setAcara((prev) => ({ ...prev, ...kolomBaru, map_version: versiBaru }));
      dispatch({
        type: 'TANDAI_TERSIMPAN',
        dikirim: boothsDikirim,
        booths: data?.booths,
      });
      return true;
    } finally {
      sedangMenyimpanRef.current = false;
    }
  }

  // Gambar dan lahan disimpan bersama susunan booth, jadi booth yang belum disimpan
  // harus diputuskan dulu supaya tidak ikut tersimpan tanpa disadari.
  function alasanBelumBisaUbahLahan() {
    if (lahanTerkunci) return alasanLahanTerkunci;
    if (konflikInfo) return 'Muat versi terbaru denah terlebih dahulu.';
    if (state.dirty) {
      return 'Ada perubahan booth yang belum disimpan. Klik Simpan draf dulu, lalu coba lagi.';
    }
    return null;
  }

  async function prosesUploadKeSupabase(file, ukuranLahan = {}) {
    const errorFile = cekFile(BUCKET.DENAH, file);
    if (errorFile) {
      throw new Error(errorFile);
    }

    const dimensi = await new Promise((resolve, reject) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve({ width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('Gagal membaca ukuran gambar.'));
      };
      img.src = objUrl;
    });

    const supabase = createClient();
    const filePath = PATH.denah(acara.id, file);

    const { error: uploadErr } = await supabase.storage
      .from(BUCKET.DENAH)
      .upload(filePath, file, { upsert: true });

    if (uploadErr) throw uploadErr;

    // Gambar yang tidak jadi dipakai dihapus lagi. Bila jawabannya tidak sampai
    // (tanpa kode galat), gambarnya mungkin sudah tersimpan, jadi dibiarkan.
    async function hapusGambarBatal() {
      const { error } = await supabase.storage
        .from(BUCKET.DENAH)
        .remove([filePath]);
      if (error) {
        console.error('[denah] Gambar yang batal dipakai gagal dihapus:', error);
      }
    }

    let tersimpan;
    try {
      tersimpan = await simpanLewatSaveMap({
        p_map_image_path: filePath,
        p_map_width_px: dimensi.width,
        p_map_height_px: dimensi.height,
        ...ukuranLahan,
      });
    } catch (err) {
      if (err?.code) await hapusGambarBatal();
      throw err;
    }

    if (!tersimpan) {
      await hapusGambarBatal();
      return false;
    }
    setUrlGambar(linkPublik(supabase, BUCKET.DENAH, filePath));
    return true;
  }

  async function handleUploadDenah(e) {
    const file = e.target.files?.[0];
    // Dikosongkan supaya file yang sama bisa dipilih lagi setelah gagal.
    e.target.value = '';
    if (!file || sedangUpload) return;

    const alasan = alasanBelumBisaUbahLahan();
    if (alasan) {
      tampilkanGalat(setPesan, 'Gambar denah belum bisa diganti', alasan);
      return;
    }

    setSedangUpload(true);
    setPesan(null);

    try {
      if (await prosesUploadKeSupabase(file)) {
        setPesan({ jenis: 'sukses', teks: 'Gambar denah berhasil diunggah.' });
      }
    } catch (err) {
      tampilkanGalat(setPesan, 'Gambar denah gagal diunggah', err);
    } finally {
      setSedangUpload(false);
    }
  }

  function handlePilihFileK10(file) {
    if (!file) return;
    const errorFile = cekFile(BUCKET.DENAH, file);
    if (errorFile) {
      tampilkanGalat(setPesan, 'Gambar tidak bisa dipakai', errorFile);
      return;
    }
    setPesan(null);
    setFileK10(file);
    setPratinjauK10(URL.createObjectURL(file));
  }

  async function handleMulaiMenggambarK10() {
    if (!fileK10 || sedangUpload) return;

    const alasan = alasanBelumBisaUbahLahan();
    if (alasan) {
      tampilkanGalat(
        setPesan,
        'Pengaturan awal denah belum bisa disimpan',
        alasan
      );
      return;
    }

    const ukuran = bacaUkuranBooth(ukuranBoothBawaan);
    if (
      !ukuran ||
      ukuran.lebar > lebarLahanAktif ||
      ukuran.panjang > panjangLahanAktif
    ) {
      tampilkanGalat(
        setPesan,
        'Ukuran booth bawaan belum bisa dipakai',
        ukuran
          ? 'Ukuran booth bawaan lebih besar dari ukuran lahan.'
          : 'Tulis ukuran booth bawaan seperti 3 × 3 atau 2,5 × 4.'
      );
      return;
    }

    if (bacaHargaBooth(hargaBawaan) === null) {
      tampilkanGalat(
        setPesan,
        'Harga bawaan belum bisa dipakai',
        'Isi harga bawaan per booth dengan angka 0 atau lebih.'
      );
      return;
    }

    setSedangUpload(true);
    setPesan(null);

    try {
      // Ukuran lahan diisi Ketua, jadi panitia hanya mengirim gambarnya.
      const tersimpan = await prosesUploadKeSupabase(
        fileK10,
        isKetua
          ? {
              p_area_width_m: Number(lebarMeter),
              p_area_length_m: Number(panjangMeter),
            }
          : {}
      );
      if (!tersimpan) {
        tampilkanGalat(
          setPesan,
          'Pengaturan awal denah belum tersimpan',
          'Rekan tim baru saja menyimpan denah ini. Muat ulang halaman untuk melihat versi terbarunya.'
        );
        return;
      }
      setFileK10(null);
      setPratinjauK10(null);
    } catch (err) {
      tampilkanGalat(setPesan, 'Pengaturan awal denah gagal disimpan', err);
    } finally {
      setSedangUpload(false);
    }
  }

  // Kontrak menyimpan ukuran booth dalam persen terhadap lahan, jadi ukuran bawaan
  // (meter) diubah dulu ke persen.
  function handleTambahBooth() {
    const ukuran = bacaUkuranBooth(ukuranBoothBawaan) || { lebar: 3, panjang: 3 };
    dispatch({
      type: 'TAMBAH_BOOTH',
      w_pct: (ukuran.lebar / lebarLahanAktif) * 100,
      h_pct: (ukuran.panjang / panjangLahanAktif) * 100,
      price: bacaHargaBooth(hargaBawaan) ?? 750000,
    });
  }

  async function handleSimpanUkuranLahan(e) {
    e.preventDefault();
    if (!isKetua || sedangSimpanLahan) return;

    const alasan = alasanBelumBisaUbahLahan();
    if (alasan) {
      tampilkanGalat(setPesan, 'Ukuran lahan belum bisa disimpan', alasan);
      return;
    }

    setSedangSimpanLahan(true);
    setPesan(null);

    try {
      const tersimpan = await simpanLewatSaveMap({
        p_area_width_m: Number(lebarMeter),
        p_area_length_m: Number(panjangMeter),
      });
      // Saat bentrok, modal ditutup supaya peringatan versinya terlihat.
      setModalLahan(false);
      if (tersimpan) {
        setPesan({ jenis: 'sukses', teks: 'Ukuran lahan berhasil disimpan.' });
      }
    } catch (err) {
      tampilkanGalat(setPesan, 'Ukuran lahan gagal disimpan', err);
    } finally {
      setSedangSimpanLahan(false);
    }
  }

  function bukaModalLahan() {
    setLebarMeter(acara.area_width_m || 40);
    setPanjangMeter(acara.area_length_m || 25);
    setModalLahan(true);
  }

  function mulaiInteraksiKanvas(e, booth, mode) {
    e.stopPropagation();
    dispatch({ type: 'PILIH_BOOTH', id: booth.id });

    if (booth.locked || !kanvasRef.current) return;

    const rect = kanvasRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const idPointer = e.pointerId;
    const awal = { ...booth };
    let terakhir = { ...booth };

    function onPointerMove(ev) {
      if (ev.pointerId !== idPointer) return;
      const dxPct = ((ev.clientX - startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - startY) / rect.height) * 100;

      if (mode === 'drag') {
        terakhir = {
          ...awal,
          x_pct: Number((awal.x_pct + dxPct).toFixed(2)),
          y_pct: Number((awal.y_pct + dyPct).toFixed(2)),
        };
      } else {
        terakhir = {
          ...awal,
          w_pct: Number(Math.max(3, awal.w_pct + dxPct).toFixed(2)),
          h_pct: Number(Math.max(3, awal.h_pct + dyPct).toFixed(2)),
        };
      }

      dispatch({
        type: 'PRATINJAU_POSISI_UKURAN',
        id: booth.id,
        x_pct: terakhir.x_pct,
        y_pct: terakhir.y_pct,
        w_pct: terakhir.w_pct,
        h_pct: terakhir.h_pct,
      });
    }

    function lepasPendengar() {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    }

    // Sentuhan diambil alih browser atau sistem: kembalikan ke posisi awal.
    function onPointerCancel(ev) {
      if (ev.pointerId !== idPointer) return;
      lepasPendengar();
      dispatch({ type: 'BATAL_GESER' });
    }

    function onPointerUp(ev) {
      if (ev.pointerId !== idPointer) return;
      lepasPendengar();

      if (
        terakhir.x_pct !== awal.x_pct ||
        terakhir.y_pct !== awal.y_pct ||
        terakhir.w_pct !== awal.w_pct ||
        terakhir.h_pct !== awal.h_pct
      ) {
        dispatch({
          type: 'UBAH_POSISI_UKURAN',
          id: booth.id,
          x_pct: terakhir.x_pct,
          y_pct: terakhir.y_pct,
          w_pct: terakhir.w_pct,
          h_pct: terakhir.h_pct,
        });
      } else {
        dispatch({ type: 'BATAL_GESER' });
      }
    }

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
  }

  async function handleSimpanDraf() {
    if (validasi.adaError || totalMasalah > 0) {
      tampilkanGalat(
        setPesan,
        'Denah belum bisa disimpan',
        'Perbaiki booth yang bertumpuk, keluar batas, atau berkode kembar sebelum menyimpan.'
      );
      return;
    }

    if (konflikInfo) {
      tampilkanGalat(
        setPesan,
        'Denah belum bisa disimpan',
        `Muat versi terbaru (versi ${konflikInfo.serverVersion}) terlebih dahulu agar perubahan ${konflikInfo.editorName} tidak tertimpa.`
      );
      return;
    }

    setSedangSimpan(true);
    setPesan(null);

    try {
      if (await simpanLewatSaveMap()) {
        setPesan({
          jenis: 'sukses',
          teks: 'Perubahan denah berhasil disimpan.',
        });
      }
    } catch (err) {
      tampilkanGalat(setPesan, 'Denah gagal disimpan', err);
    } finally {
      setSedangSimpan(false);
    }
  }

  async function handleTerbitkan() {
    if (!isKetua) return;
    setSedangTerbit(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('publish_event', {
        p_event_id: acara.id,
      });

      if (error) throw error;

      setAcara((prev) => ({
        ...prev,
        status: 'published',
        first_published_at:
          prev.first_published_at || new Date().toISOString(),
      }));
      setModalTerbit(false);
      setPesan({
        jenis: 'sukses',
        teks: 'Denah & acara berhasil diterbitkan ke halaman publik.',
      });
    } catch (err) {
      tampilkanGalat(setPesan, 'Denah gagal diterbitkan', err);
    } finally {
      setSedangTerbit(false);
    }
  }

  async function handleResetTampilanBooth(e) {
    e.preventDefault();
    if (!isKetua || !boothTargetReset || !alasanReset.trim()) return;

    setSedangResetTampilan(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('reset_booth_design', {
        p_application_id: boothTargetReset.application_id,
        p_reason: alasanReset.trim(),
      });

      if (error) throw error;

      setDaftarModerasi((prev) =>
        prev.map((item) =>
          item.application_id === boothTargetReset.application_id
            ? {
                ...item,
                template: 'tenda',
                color: '#C9A97A',
                signboard_text: item.business_name.toUpperCase(),
                logo_url: null,
                updated_at: null,
                has_customization: false,
              }
            : item
        )
      );

      setPesan({
        jenis: 'sukses',
        teks: `Tampilan booth ${boothTargetReset.booth_code} · ${boothTargetReset.business_name} berhasil di-reset ke bawaan.`,
      });
      setBoothTargetReset(null);
      setAlasanReset('');
    } catch (err) {
      tampilkanGalat(setPesan, 'Tampilan booth gagal di-reset', err);
    } finally {
      setSedangResetTampilan(false);
    }
  }

  function tambahFasilitas() {
    const teks = fasilitasBaru.trim();
    if (!boothTerpilih || boothTerpilih.locked || !teks) return;

    // "Dekat panggung" disimpan sebagai dekat_panggung (kontrak bagian 9.3).
    const kunci = Object.keys(FASILITAS).find(
      (k) => k === teks.toLowerCase() || FASILITAS[k].toLowerCase() === teks.toLowerCase()
    );
    const fasilitas = kunci || teks;
    const daftarLama = boothTerpilih.facilities || [];
    if (daftarLama.includes(fasilitas)) {
      setFasilitasBaru('');
      return;
    }
    const daftarBaru = [...daftarLama, fasilitas];
    dispatch({
      type: 'UBAH_ATRIBUT_BOOTH',
      id: boothTerpilih.id,
      perubahan: { facilities: daftarBaru },
    });
    setFasilitasBaru('');
    setSedangTambahFasilitas(false);
  }

  function hapusFasilitas(idx) {
    if (!boothTerpilih || boothTerpilih.locked) return;
    const daftarBaru = (boothTerpilih.facilities || []).filter(
      (_, i) => i !== idx
    );
    dispatch({
      type: 'UBAH_ATRIBUT_BOOTH',
      id: boothTerpilih.id,
      perubahan: { facilities: daftarBaru },
    });
  }

  const lebarLahanAktif = Number(acara.area_width_m || lebarMeter) || 40;
  const panjangLahanAktif = Number(acara.area_length_m || panjangMeter) || 25;

  const rasioAspek =
    acara.map_width_px && acara.map_height_px
      ? `${acara.map_width_px} / ${acara.map_height_px}`
      : '16 / 10';

  const namaFileLatar = acara.map_image_path
    ? String(acara.map_image_path).split('/').pop()
    : 'denah-lokasi.png';

  const bolehTerbit =
    isKetua &&
    acara.status !== 'published' &&
    !state.dirty &&
    state.present.length > 0 &&
    !validasi.adaError &&
    totalMasalah === 0 &&
    !konflikInfo;

  const ukuranLahanValidK10 = isKetua
    ? Number(lebarMeter) > 0 && Number(panjangMeter) > 0
    : ukuranLahanTerisi;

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
        <div className="max-w-[1320px] mx-auto space-y-5">
          {!urlGambar ? (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
                  <span>
                    {isKetua ? 'KETUA ACARA' : 'PANITIA DENAH'} · {acara.name}
                  </span>
                  <span className="w-7 h-[1px] bg-[#463F35]" />
                </div>
                <h1 className="text-[32px] font-extrabold tracking-tight text-[#F7F4EF] leading-none">
                  Siapkan denah
                </h1>
                <p className="text-xs text-[#8C857B] pt-1">
                  {isKetua
                    ? 'Dua langkah sebelum kamu bisa menggambar booth: unggah foto lahan, lalu isi ukuran aslinya.'
                    : 'Unggah foto lahan untuk mulai menggambar booth. Ukuran aslinya diisi oleh Ketua Acara.'}
                </p>
              </div>

              {pesan?.jenis === 'sukses' && (
                <div
                  role="status"
                  className="p-3.5 rounded-2xl text-xs border bg-[#16261E] border-[#264D39] text-[#A8E6C3]"
                >
                  {pesan.teks}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file) handlePilihFileK10(file);
                  }}
                  className="lg:col-span-7 min-h-[430px] rounded-2xl bg-[#1D1B17] border-2 border-dashed border-[#5B5041] flex flex-col items-center justify-center p-8 text-center"
                >
                  {pratinjauK10 ? (
                    <div className="space-y-4 w-full">
                      <img
                        src={pratinjauK10}
                        alt="Pratinjau denah lahan"
                        className="max-h-72 mx-auto rounded-xl object-contain border border-[#34302A]"
                      />
                      <p className="text-xs font-semibold text-[#E8E3DA]">
                        {fileK10?.name}
                      </p>
                      <label className="inline-block px-4 py-2 rounded-xl bg-[#292621] border border-[#3D3830] text-xs font-semibold text-[#E5D5BC] hover:bg-[#332F29] cursor-pointer transition">
                        Ganti foto denah
                        <input
                          type="file"
                          accept="image/png,image/jpeg"
                          onChange={(e) =>
                            handlePilihFileK10(e.target.files?.[0])
                          }
                          className="hidden"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="max-w-sm space-y-4">
                      <div className="w-12 h-12 mx-auto rounded-full bg-[#E5D5BC] text-[#171614] flex items-center justify-center">
                        <svg
                          className="w-5 h-5"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                        >
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="17 8 12 3 7 8" />
                          <line x1="12" y1="3" x2="12" y2="15" />
                        </svg>
                      </div>

                      <div className="space-y-1.5">
                        <h2 className="text-lg font-extrabold text-[#F5F2EC]">
                          Seret foto denah lahan ke sini
                        </h2>
                        <p className="text-xs text-[#9D968C] leading-relaxed">
                          PNG atau JPG, maks 10 MB. Foto dari atas paling mudah
                          dipakai: drone, denah gedung, atau sketsa yang
                          difoto lurus.
                        </p>
                      </div>

                      <div>
                        <label className="inline-block px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 cursor-pointer transition">
                          Pilih file
                          <input
                            type="file"
                            accept="image/png,image/jpeg"
                            onChange={(e) =>
                              handlePilihFileK10(e.target.files?.[0])
                            }
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 bg-[#181715] rounded-2xl border border-[#2A2825] p-6 flex flex-col justify-between space-y-5">
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <h2 className="text-base font-extrabold text-[#F5F2EC]">
                        Ukuran lahan asli
                      </h2>
                      <p className="text-xs text-[#8C857B] leading-relaxed">
                        Dipakai untuk skala: 1 kotak grid = 1 meter. Booth
                        tidak bisa digambar di luar lahan.
                      </p>
                    </div>

                    {isKetua ? (
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="space-y-1.5">
                          <label htmlFor="denah-panjang" className="font-semibold text-[#D6D0C7]">
                            Panjang (m)
                          </label>
                          <input
                            id="denah-panjang"
                            type="number"
                            min="1"
                            value={lebarMeter}
                            onChange={(e) => setLebarMeter(e.target.value)}
                            className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="denah-lebar" className="font-semibold text-[#D6D0C7]">
                            Lebar (m)
                          </label>
                          <input
                            id="denah-lebar"
                            type="number"
                            min="1"
                            value={panjangMeter}
                            onChange={(e) => setPanjangMeter(e.target.value)}
                            className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="rounded-xl bg-[#131312] border border-[#262421] px-3.5 py-3 text-xs text-[#9D968C] leading-relaxed">
                        {ukuranLahanTerisi
                          ? `Ukuran lahan ${acara.area_width_m} × ${acara.area_length_m} m, diisi oleh Ketua Acara.`
                          : 'Ukuran lahan diisi oleh Ketua Acara. Kamu bisa mulai menggambar booth lebih dulu.'}
                      </p>
                    )}

                    <div className="space-y-1.5 text-xs">
                      <label htmlFor="denah-ukuran-booth-bawaan" className="font-semibold text-[#D6D0C7]">
                        Ukuran booth bawaan
                      </label>
                      <input
                        id="denah-ukuran-booth-bawaan"
                        type="text"
                        value={ukuranBoothBawaan}
                        onChange={(e) => setUkuranBoothBawaan(e.target.value)}
                        className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                      />
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label htmlFor="denah-harga-bawaan-per-booth" className="font-semibold text-[#D6D0C7]">
                        Harga bawaan per booth
                      </label>
                      <input
                        id="denah-harga-bawaan-per-booth"
                        type="number"
                        min="0"
                        step="50000"
                        value={hargaBawaan}
                        onChange={(e) => setHargaBawaan(e.target.value)}
                        className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                      />
                    </div>

                    <div className="rounded-xl bg-[#131312] border border-[#262421] p-4 space-y-2.5 text-xs">
                      <div className="flex items-center gap-2.5 text-[#D6D0C7]">
                        <span className="w-4 h-4 rounded-full bg-[#7ED9A4] text-[#13241B] flex items-center justify-center text-[10px] font-bold">
                          ✓
                        </span>
                        <span>Acara sudah dibuat</span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        {fileK10 ? (
                          <span className="w-4 h-4 rounded-full bg-[#7ED9A4] text-[#13241B] flex items-center justify-center text-[10px] font-bold">
                            ✓
                          </span>
                        ) : (
                          <span className="w-4 h-4 rounded-full bg-[#2A2825]" />
                        )}
                        <span
                          className={
                            fileK10 ? 'text-[#D6D0C7]' : 'text-[#9D968C]'
                          }
                        >
                          Foto denah diunggah
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        {ukuranLahanValidK10 ? (
                          <span className="w-4 h-4 rounded-full bg-[#7ED9A4] text-[#13241B] flex items-center justify-center text-[10px] font-bold">
                            ✓
                          </span>
                        ) : (
                          <span className="w-4 h-4 rounded-full bg-[#2A2825]" />
                        )}
                        <span
                          className={
                            ukuranLahanValidK10
                              ? 'text-[#D6D0C7]'
                              : 'text-[#9D968C]'
                          }
                        >
                          Ukuran lahan diisi
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={
                        !fileK10 ||
                        (isKetua && !ukuranLahanValidK10) ||
                        sedangUpload ||
                        lahanTerkunci
                      }
                      onClick={handleMulaiMenggambarK10}
                      className="w-full py-3 px-4 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:bg-[#5E584F] disabled:text-[#24211D] transition"
                    >
                      {sedangUpload
                        ? 'Mengunggah denah...'
                        : 'Mulai menggambar booth'}
                    </button>
                    {lahanTerkunci && (
                      <p className="text-[11px] text-[#E8C587]">
                        {alasanLahanTerkunci}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Judul halaman selalu paling atas, sejajar dengan halaman Ketua lain */}
              {tabAktif === 'denah' ? (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
                    <span>
                      {isKetua ? 'KETUA ACARA' : 'PANITIA DENAH'} ·{' '}
                      {acara.name}
                    </span>
                    <span className="w-7 h-[1px] bg-[#463F35]" />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <h1 className="text-[32px] font-extrabold tracking-tight text-[#F7F4EF] leading-none">
                        Editor denah
                      </h1>
                      <span className="px-3.5 py-1 rounded-full text-xs font-medium bg-[#22201E] border border-[#322F2C] text-[#B8B1A6]">
                        {acara.status === 'published'
                          ? 'Terbit · publik'
                          : pernahTerbit
                          ? `Draf · pernah terbit · ${totalPengajuanTersimpan} pengajuan tersimpan`
                          : 'Draf · belum terbit'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3.5 px-3.5 py-2 rounded-xl bg-[#181715] border border-[#2A2825] text-[11px]">
                      <span className="inline-flex items-center gap-1.5 text-[#D6D0C7]">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#193027] border border-[#2C4F41]" />
                        <span>Tersedia ({jumlahTersedia})</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#A8BDF0]">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#1F273B] border border-[#324061]" />
                        <span>Diajukan ({jumlahDiajukan})</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#E5D5BC]">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#4A3823] border border-[#C9A97A]" />
                        <span>
                          Terisi ({jumlahTerisi}) · Dipesan ({jumlahDipesan}) ·
                          Ditutup ({jumlahDitutup})
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
                    <span>
                      {isKetua ? 'KETUA ACARA' : 'PANITIA DENAH'} ·{' '}
                      {acara.name}
                    </span>
                    <span className="w-7 h-[1px] bg-[#463F35]" />
                  </div>
                  <h1 className="text-[32px] font-extrabold tracking-tight text-[#F7F4EF] leading-none">
                    Moderasi tampilan booth
                  </h1>
                  <p className="text-xs text-[#8C857B] pt-1">
                    {isKetua
                      ? 'Tenant bisa mengubah template, warna, logo, dan papan nama sampai H-1. Kalau ada yang tidak pantas, reset ke tampilan bawaan dan beri alasan.'
                      : 'Pantau kustomisasi tampilan setiap booth tenant secara 3D. Jika ada konten yang tidak pantas, hubungi Ketua Acara untuk melakukan reset tampilan.'}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262421] pb-4">
                <div className="inline-flex items-center gap-1.5 p-1 rounded-2xl bg-[#181715] border border-[#2A2825]">
                  <button
                    type="button"
                    onClick={() => {
                      setTabAktif('denah');
                      setPesan(null);
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                      tabAktif === 'denah'
                        ? 'bg-[#2B2721] text-[#F7F4EF] border border-[#463F35]'
                        : 'text-[#8C857B] hover:text-[#D6D0C7]'
                    }`}
                  >
                    Denah 2D
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTabAktif('moderasi');
                      setPesan(null);
                    }}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
                      tabAktif === 'moderasi'
                        ? 'bg-[#2B2721] text-[#F7F4EF] border border-[#463F35]'
                        : 'text-[#8C857B] hover:text-[#D6D0C7]'
                    }`}
                  >
                    <span>Moderasi tampilan</span>
                    {daftarModerasi.length > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          tabAktif === 'moderasi'
                            ? 'bg-[#E5D5BC] text-[#171614]'
                            : 'bg-[#252320] text-[#B8B1A6]'
                        }`}
                      >
                        {daftarModerasi.length}
                      </span>
                    )}
                  </button>
                </div>

                {tabAktif === 'denah' && (
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleSimpanDraf}
                      disabled={
                        sedangSimpan ||
                        sedangUpload ||
                        sedangSimpanLahan ||
                        validasi.adaError ||
                        totalMasalah > 0 ||
                        Boolean(konflikInfo)
                      }
                      className="px-4 py-2.5 rounded-xl bg-[#242220] border border-[#34312E] text-[#F3EFEA] text-xs font-semibold hover:bg-[#2E2B28] disabled:opacity-40 transition"
                    >
                      {sedangSimpan ? 'Menyimpan...' : 'Simpan draf'}
                    </button>
                    {isKetua && (
                      <button
                        type="button"
                        onClick={() => setModalTerbit(true)}
                        disabled={!bolehTerbit}
                        className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition ${
                          bolehTerbit
                            ? 'bg-[#E5D5BC] text-[#171715] hover:opacity-90'
                            : 'bg-[#5A544B] text-[#1D1C1A] cursor-not-allowed'
                        }`}
                      >
                        {acara.status === 'published'
                          ? 'Sudah terbit'
                          : 'Terbitkan denah'}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {!isKetua && (
                <div className="rounded-xl bg-[#181B22] border border-[#2A3346] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <p className="text-[#C7D3EB]">
                    <span className="font-bold text-[#95B4F0]">
                      Mode Panitia Denah:
                    </span>{' '}
                    Kamu bisa menambah, mengatur posisi, harga, fasilitas, dan
                    menyimpan draf denah. Penerbitan ke publik dan reset
                    tampilan tenant dikelola oleh Ketua Acara.
                  </p>
                </div>
              )}

              {!ukuranLahanTerisi && !lahanTerkunci && (
                <div
                  role="status"
                  className="rounded-xl bg-[#2A2318] border border-[#594726] px-4 py-3 text-xs text-[#F0C878]"
                >
                  Ukuran lahan asli belum diisi, jadi ukuran booth memakai
                  perkiraan 40 × 25 m.{' '}
                  {isKetua
                    ? 'Isi lewat tombol Lahan di atas kanvas.'
                    : 'Minta Ketua Acara mengisinya.'}
                </div>
              )}

              {pesan?.jenis === 'sukses' && (
                <div
                  role="status"
                  className="p-3.5 rounded-2xl text-xs border bg-[#16261E] border-[#264D39] text-[#A8E6C3]"
                >
                  {pesan.teks}
                </div>
              )}

              {tabAktif === 'denah' ? (
                <>
                  {galatStatusBooth && (
                    <div
                      role="alert"
                      className="rounded-2xl bg-[#271819] border border-[#472527] px-5 py-4 space-y-0.5"
                    >
                      <p className="text-sm font-bold text-[#F5C2C2]">
                        Status pengajuan booth gagal dimuat
                      </p>
                      <p className="text-xs text-[#C79B9B] leading-relaxed">
                        Booth yang sudah punya pengajuan bisa tampak kosong di
                        sini, dan perubahannya akan ditolak saat disimpan. Muat
                        ulang halaman. Jika tetap muncul, hubungi admin
                        CampusBooth.
                      </p>
                    </div>
                  )}

                  {konflikInfo && (
                    <div className="rounded-2xl bg-[#25171F] border border-[#5B3147] px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        <div className="mt-0.5 text-[#E88EA8] shrink-0">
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
                        <div className="space-y-1">
                          <p className="text-sm font-bold text-[#F5A8BE]">
                            {konflikInfo.editorName} baru menyimpan versi baru
                            denah (versi {konflikInfo.serverVersion})
                          </p>
                          <p className="text-xs text-[#D6B0BD] leading-relaxed">
                            Kamu masih mengedit versi {konflikInfo.localVersion}.
                            Muat versi terbaru dulu supaya perubahanmu tidak
                            menimpa milik {konflikInfo.editorName}.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 self-start lg:self-center">
                        <button
                          type="button"
                          onClick={() => setModalPerubahan(true)}
                          className="px-3.5 py-2 text-xs font-bold text-[#F3EFEA] hover:underline"
                        >
                          Lihat perubahan
                        </button>
                        <button
                          type="button"
                          disabled={sedangMuatUlang}
                          onClick={handleMuatVersiTerbaru}
                          className="px-4 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
                        >
                          {sedangMuatUlang ? 'Memuat...' : 'Muat versi terbaru'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          dispatch({ type: 'PILIH_BOOTH', id: null })
                        }
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#27231E] border border-[#C9A97A] text-[#F3EFEA] text-xs font-medium hover:bg-[#302B25] transition"
                      >
                        <svg
                          className="w-4 h-4 shrink-0"
                          viewBox="0 0 18 18"
                          fill="none"
                        >
                          <path
                            d="M3 2.25H6.75C7.16421 2.25 7.5 2.58579 7.5 3V6.75C7.5 7.16421 7.16421 7.5 6.75 7.5H3C2.58579 7.5 2.25 7.16421 2.25 6.75V3C2.25 2.58579 2.58579 2.25 3 2.25Z"
                            stroke="#B9B2A7"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M11.25 2.25H15C15.4142 2.25 15.75 2.58579 15.75 3V6.75C15.75 7.16421 15.4142 7.5 15 7.5H11.25C10.8358 7.5 10.5 7.16421 10.5 6.75V3C10.5 2.58579 10.8358 2.25 11.25 2.25Z"
                            stroke="#B9B2A7"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M11.25 10.5H15C15.4142 10.5 15.75 10.8358 15.75 11.25V15C15.75 15.4142 15.4142 15.75 15 15.75H11.25C10.8358 15.75 10.5 15.4142 10.5 15V11.25C10.5 10.8358 10.8358 10.5 11.25 10.5Z"
                            stroke="#B9B2A7"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M3 10.5H6.75C7.16421 10.5 7.5 10.8358 7.5 11.25V15C7.5 15.4142 7.16421 15.75 6.75 15.75H3C2.58579 15.75 2.25 15.4142 2.25 15V11.25C2.25 10.8358 2.58579 10.5 3 10.5Z"
                            stroke="#B9B2A7"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span>Pilih</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleTambahBooth}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] text-xs font-medium hover:border-[#4A4640] transition"
                      >
                        <span className="text-sm leading-none">+</span>
                        <span>Tambah booth</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          boothTerpilih &&
                          !boothTerpilih.locked &&
                          !hapusTerkunci &&
                          dispatch({ type: 'HAPUS_BOOTH', id: boothTerpilih.id })
                        }
                        disabled={
                          !boothTerpilih || boothTerpilih.locked || hapusTerkunci
                        }
                        title={
                          hapusTerkunci
                            ? 'Booth tidak bisa dihapus karena acara sudah pernah diterbitkan'
                            : undefined
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] text-xs font-medium hover:border-[#4A4640] disabled:opacity-40 transition"
                      >
                        <span>×</span>
                        <span>Hapus</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => dispatch({ type: 'UNDO' })}
                        disabled={state.past.length === 0}
                        title="Urungkan (Ctrl+Z)"
                        className="p-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] hover:border-[#4A4640] disabled:opacity-35 transition"
                      >
                        <svg
                          className="w-4 h-4"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path
                            d="M9 14L4 9l5-5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>

                      <button
                        type="button"
                        onClick={() => dispatch({ type: 'REDO' })}
                        disabled={state.future.length === 0}
                        title="Ulangi (Ctrl+Shift+Z)"
                        className="p-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] hover:border-[#4A4640] disabled:opacity-35 transition"
                      >
                        <svg
                          className="w-4 h-4"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path
                            d="M15 14l5-5-5-5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5v0A5.5 5.5 0 0 0 9.5 20H13"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>

                      <label
                        title={lahanTerkunci ? alasanLahanTerkunci : undefined}
                        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] text-xs font-medium transition ${
                          lahanTerkunci
                            ? 'opacity-50 cursor-not-allowed'
                            : 'cursor-pointer hover:border-[#4A4640]'
                        }`}
                      >
                        <svg
                          className="w-4 h-4 shrink-0"
                          viewBox="0 0 18 18"
                          fill="none"
                        >
                          <path
                            d="M3.75 2.25H14.25C15.0784 2.25 15.75 2.92157 15.75 3.75V14.25C15.75 15.0784 15.0784 15.75 14.25 15.75H3.75C2.92157 15.75 2.25 15.0784 2.25 14.25V3.75C2.25 2.92157 2.92157 2.25 3.75 2.25Z"
                            stroke="#B9B2A7"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M8.25 6.75C8.25 7.57843 7.57843 8.25 6.75 8.25C5.92157 8.25 5.25 7.57843 5.25 6.75C5.25 5.92157 5.92157 5.25 6.75 5.25C7.57843 5.25 8.25 5.92157 8.25 6.75Z"
                            stroke="#B9B2A7"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M15.75 11.25L13.4355 8.93552C13.1542 8.65431 12.7727 8.49634 12.375 8.49634C11.9773 8.49634 11.5958 8.65431 11.3145 8.93552L4.5 15.75"
                            stroke="#B9B2A7"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span>
                          {sedangUpload
                            ? 'Mengunggah...'
                            : 'Ganti gambar denah'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg"
                          onChange={handleUploadDenah}
                          disabled={
                            sedangUpload || sedangSimpan || lahanTerkunci
                          }
                          className="hidden"
                        />
                      </label>

                      <button
                        type="button"
                        disabled={!isKetua || lahanTerkunci}
                        onClick={bukaModalLahan}
                        title={
                          !isKetua
                            ? 'Ukuran lahan diatur oleh Ketua Acara'
                            : lahanTerkunci
                              ? alasanLahanTerkunci
                              : 'Ubah ukuran lahan asli'
                        }
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] text-xs font-medium hover:border-[#4A4640] disabled:opacity-65 disabled:cursor-default transition"
                      >
                        <svg
                          className="w-4 h-4 shrink-0"
                          viewBox="0 0 18 18"
                          fill="none"
                        >
                          <path
                            d="M10.5795 4.1647C10.7877 4.26874 11.0173 4.3229 11.25 4.3229C11.4827 4.3229 11.7123 4.26874 11.9205 4.1647L14.6648 2.7922C14.7792 2.73502 14.9063 2.70806 15.0341 2.71388C15.1619 2.7197 15.2861 2.7581 15.3948 2.82545C15.5036 2.89279 15.5933 2.98684 15.6555 3.09864C15.7177 3.21044 15.7502 3.33628 15.75 3.4642V13.0372C15.7499 13.1764 15.7111 13.3129 15.6378 13.4313C15.5646 13.5498 15.4598 13.6455 15.3353 13.7077L11.9205 15.4155C11.7123 15.5195 11.4827 15.5736 11.25 15.5736C11.0173 15.5736 10.7877 15.5195 10.5795 15.4155L7.4205 13.836C7.2123 13.7319 6.98275 13.6778 6.75 13.6778C6.51726 13.6778 6.2877 13.7319 6.0795 13.836L3.33525 15.2085C3.22077 15.2657 3.09354 15.2926 2.96569 15.2868C2.83784 15.2809 2.71362 15.2424 2.60484 15.175C2.49606 15.1076 2.40635 15.0134 2.34424 14.9015C2.28213 14.7896 2.24969 14.6637 2.25 14.5357V4.96345C2.25008 4.8242 2.28891 4.68773 2.36217 4.56931C2.43542 4.45088 2.54019 4.35519 2.66475 4.29295L6.0795 2.5852C6.2877 2.48116 6.51726 2.427 6.75 2.427C6.98275 2.427 7.2123 2.48116 7.4205 2.5852L10.5795 4.1647Z"
                            stroke="#B9B2A7"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M11.25 4.323V15.573"
                            stroke="#B9B2A7"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M6.75 2.427V13.677"
                            stroke="#B9B2A7"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span>
                          Lahan {lebarLahanAktif} × {panjangLahanAktif} m
                        </span>
                      </button>
                    </div>

                    <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-xs text-[#E6E1D8]">
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(70, z - 10))}
                        className="px-1.5 text-[#9D968C] hover:text-white"
                        title="Perkecil"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom(100)}
                        className="inline-flex items-center gap-1.5 px-1.5 font-medium"
                        title="Reset Zoom"
                      >
                        <svg
                          className="w-3.5 h-3.5 text-[#B8B1A6]"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <circle cx="11" cy="11" r="7" />
                          <path d="M21 21l-4.35-4.35" strokeLinecap="round" />
                        </svg>
                        <span>{zoom}%</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(140, z + 10))}
                        className="px-1.5 text-[#9D968C] hover:text-white"
                        title="Perbesar"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    <div className="lg:col-span-8 xl:col-span-9 bg-[#191816] rounded-2xl border border-[#2B2927] p-6 sm:p-8 overflow-auto">
                      <div
                        style={{ width: `${zoom}%`, minWidth: '100%' }}
                        className="mx-auto transition-all duration-150"
                      >
                        <div
                          ref={kanvasRef}
                          onPointerDown={(e) => {
                            if (e.target === e.currentTarget) {
                              dispatch({ type: 'PILIH_BOOTH', id: null });
                            }
                          }}
                          style={{ aspectRatio: rasioAspek }}
                          className="relative w-full overflow-hidden rounded-xl bg-[#EFECE6] shadow-2xl select-none"
                        >
                          <img
                            src={urlGambar}
                            alt="Denah Acara"
                            draggable={false}
                            className="w-full h-full object-fill pointer-events-none"
                          />

                          <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-[#171715]/85 text-[#E6E1D8] text-[11px] font-medium pointer-events-none">
                            {namaFileLatar} · latar
                          </div>

                          {state.present.map((b) => {
                            const terpilih = b.id === state.selectedId;
                            const lawanTumpuk = petaLawanTumpuk[b.id];
                            const bertumpuk =
                              validasi.idBertumpuk.has(b.id) ||
                              Boolean(lawanTumpuk);
                            const keluarBatas = validasi.idKeluarBatas.has(
                              b.id
                            );
                            const kodeKembar = validasi.idKodeKembar.has(b.id);
                            const bermasalah =
                              bertumpuk || keluarBatas || kodeKembar;
                            const sedangDiajukan = (b.pending_count || 0) > 0;
                            const sudahTerisiTenant = Boolean(b.is_booked);

                            const lebarBoothM = (
                              (b.w_pct / 100) *
                              lebarLahanAktif
                            )
                              .toFixed(1)
                              .replace(/\.0$/, '');
                            const panjangBoothM = (
                              (b.h_pct / 100) *
                              panjangLahanAktif
                            )
                              .toFixed(1)
                              .replace(/\.0$/, '');

                            let gayaWarnaBooth =
                              'bg-[#193027]/95 border border-[#2C4F41] text-[#F3EFEA] hover:border-[#8C857B] z-10';

                            if (bermasalah) {
                              gayaWarnaBooth =
                                'bg-[#2D1919]/95 border-2 border-[#E05252] text-[#F5B7B7] z-20';
                            } else if (sudahTerisiTenant) {
                              gayaWarnaBooth = terpilih
                                ? 'bg-[#574128]/95 border-2 border-[#F5E6CE] text-[#FFF8EE] shadow-[0_0_0_3px_rgba(201,169,122,0.35)] z-30'
                                : 'bg-[#4A3823]/95 border border-[#C9A97A] text-[#F7E8D0] hover:border-[#E5D5BC] z-20';
                            } else if (terpilih) {
                              gayaWarnaBooth =
                                'bg-[#1D1C1A]/95 border-2 border-[#E5D5BC] text-[#F7F4EF] shadow-[0_0_0_3px_rgba(229,213,188,0.22)] z-30';
                            }

                            return (
                              <div
                                key={b.id}
                                onPointerDown={(e) =>
                                  mulaiInteraksiKanvas(e, b, 'drag')
                                }
                                style={{
                                  left: `${b.x_pct}%`,
                                  top: `${b.y_pct}%`,
                                  width: `${b.w_pct}%`,
                                  height: `${b.h_pct}%`,
                                }}
                                className={`absolute rounded-lg flex flex-col items-center justify-center text-center transition-colors px-1 ${
                                  b.locked ? 'cursor-pointer' : 'cursor-move touch-none'
                                } ${gayaWarnaBooth}`}
                              >
                                {terpilih && bertumpuk && (
                                  <div className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 rounded-md bg-[#E04F4F] text-white text-[10px] font-bold shadow-md flex items-center gap-1 pointer-events-none">
                                    <span>⚠</span>
                                    <span>
                                      Bertumpuk dengan{' '}
                                      {lawanTumpuk || 'booth lain'}
                                    </span>
                                  </div>
                                )}

                                {!(terpilih && bertumpuk) &&
                                  !sudahTerisiTenant &&
                                  sedangDiajukan && (
                                    <div className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-0.5 rounded-full bg-[#1F273B] border border-[#324061] text-[#A8BDF0] text-[10px] font-bold shadow pointer-events-none">
                                      {b.pending_count > 1
                                        ? `${b.pending_count} Diajukan`
                                        : 'Diajukan'}
                                    </div>
                                  )}

                                <span className="text-xs font-extrabold leading-tight truncate max-w-full">
                                  {b.code || '?'}
                                </span>
                                <span
                                  className={`text-[10px] leading-tight mt-0.5 truncate max-w-full ${
                                    sudahTerisiTenant
                                      ? 'text-[#E8CFA8]'
                                      : 'text-[#B8B1A6]'
                                  }`}
                                >
                                  {lebarBoothM}×{panjangBoothM} m
                                </span>

                                {!b.locked && (
                                  <div
                                    onPointerDown={(e) =>
                                      mulaiInteraksiKanvas(e, b, 'resize')
                                    }
                                    title="Tarik untuk mengubah ukuran"
                                    className="absolute -bottom-1 -right-1 w-3 h-3 rounded-sm bg-[#E5D5BC] border border-[#171715] cursor-nwse-resize touch-none"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-4 xl:col-span-3 space-y-4">
                      <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-extrabold text-[#F5F2EC]">
                            Booth terpilih
                          </h2>
                        </div>

                        {boothTerpilih ? (
                          <div className="space-y-4 text-xs">
                            {boothTerpilih.is_booked && (
                              <div className="rounded-xl bg-[#2B2116] border border-[#735A38] p-3.5 space-y-1.5">
                                <p className="text-xs font-bold text-[#F2DEC0]">
                                  {boothTerpilih.code || 'Booth'}{' '}
                                  {boothTerpilih.tenant_info?.status === 'closed'
                                    ? 'ditutup karena tenant mundur atau batal mendekati hari acara'
                                    : `sudah terisi tenant · ${
                                        boothTerpilih.tenant_info
                                          ?.business_name || 'Tenant'
                                      }`}
                                </p>
                                <p className="text-[11px] text-[#D8C19E] leading-relaxed">
                                  Posisi, ukuran, fasilitas, dan penghapusan
                                  dikunci karena booth sudah pernah disetujui
                                  untuk tenant. Harga sudah terkunci sejak denah
                                  pertama kali terbit.
                                </p>
                              </div>
                            )}

                            {!boothTerpilih.is_booked &&
                              (boothTerpilih.pending_count || 0) > 0 && (
                                <div className="rounded-xl bg-[#1A202E] border border-[#2C374F] p-3.5 space-y-2">
                                  <p className="text-xs font-bold text-[#95B4F0]">
                                    {boothTerpilih.code || 'Booth'} punya{' '}
                                    {boothTerpilih.pending_count} pengajuan
                                    menunggu
                                  </p>
                                  {boothTerpilih.pending_apps?.length > 0 && (
                                    <ul className="space-y-1 text-[11px] text-[#C8D5F0]">
                                      {boothTerpilih.pending_apps.map((app) => (
                                        <li
                                          key={app.id}
                                          className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#141924]"
                                        >
                                          <span className="truncate font-semibold">
                                            {app.business_name}
                                          </span>
                                          <span className="text-[10px] text-[#8EA6D9] shrink-0">
                                            Diajukan
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                  <p className="text-[11px] text-[#B4C4E4] leading-relaxed">
                                    Posisi, ukuran, fasilitas, dan penghapusan
                                    dikunci sampai pengajuannya diputuskan. Harga
                                    sudah terkunci sejak denah pertama kali
                                    terbit.
                                  </p>
                                </div>
                              )}

                            <div className="space-y-1.5">
                              <label htmlFor="denah-kode-booth" className="font-semibold text-[#D6D0C7]">
                                Kode booth
                              </label>
                              <input
                                id="denah-kode-booth"
                                type="text"
                                disabled={boothTerpilih.locked}
                                value={boothTerpilih.code}
                                onChange={(e) =>
                                  dispatch({
                                    type: 'UBAH_ATRIBUT_BOOTH',
                                    id: boothTerpilih.id,
                                    perubahan: { code: e.target.value },
                                  })
                                }
                                placeholder="Contoh: A1"
                                className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC] disabled:opacity-45 disabled:cursor-not-allowed"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                              <div className="space-y-1.5">
                                <label htmlFor="denah-lebar-2" className="font-semibold text-[#D6D0C7]">
                                  Lebar
                                </label>
                                <div className="relative">
                                  <input
                                    id="denah-lebar-2"
                                    type="number"
                                    min="0.5"
                                    step="0.5"
                                    disabled={boothTerpilih.locked}
                                    value={Number(
                                      (
                                        (boothTerpilih.w_pct / 100) *
                                        lebarLahanAktif
                                      ).toFixed(1)
                                    )}
                                    onChange={(e) => {
                                      const m = Math.max(
                                        0.5,
                                        Number(e.target.value) || 0.5
                                      );
                                      const wPct = Number(
                                        ((m / lebarLahanAktif) * 100).toFixed(2)
                                      );
                                      dispatch({
                                        type: 'UBAH_POSISI_UKURAN',
                                        id: boothTerpilih.id,
                                        x_pct: boothTerpilih.x_pct,
                                        y_pct: boothTerpilih.y_pct,
                                        w_pct: wPct,
                                        h_pct: boothTerpilih.h_pct,
                                      });
                                    }}
                                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] pl-3.5 pr-7 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC] disabled:opacity-45 disabled:cursor-not-allowed"
                                  />
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9D968C]">
                                    m
                                  </span>
                                </div>
                              </div>

                              <div className="space-y-1.5">
                                <label htmlFor="denah-panjang-2" className="font-semibold text-[#D6D0C7]">
                                  Panjang
                                </label>
                                <div className="relative">
                                  <input
                                    id="denah-panjang-2"
                                    type="number"
                                    min="0.5"
                                    step="0.5"
                                    disabled={boothTerpilih.locked}
                                    value={Number(
                                      (
                                        (boothTerpilih.h_pct / 100) *
                                        panjangLahanAktif
                                      ).toFixed(1)
                                    )}
                                    onChange={(e) => {
                                      const m = Math.max(
                                        0.5,
                                        Number(e.target.value) || 0.5
                                      );
                                      const hPct = Number(
                                        ((m / panjangLahanAktif) * 100).toFixed(
                                          2
                                        )
                                      );
                                      dispatch({
                                        type: 'UBAH_POSISI_UKURAN',
                                        id: boothTerpilih.id,
                                        x_pct: boothTerpilih.x_pct,
                                        y_pct: boothTerpilih.y_pct,
                                        w_pct: boothTerpilih.w_pct,
                                        h_pct: hPct,
                                      });
                                    }}
                                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] pl-3.5 pr-7 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC] disabled:opacity-45 disabled:cursor-not-allowed"
                                  />
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9D968C]">
                                    m
                                  </span>
                                </div>
                              </div>
                            </div>

                            <p className="text-[11px] text-[#9D968C] leading-relaxed">
                              Ukuran meter dihitung dari lahan {lebarLahanAktif}{' '}
                              × {panjangLahanAktif} m. Posisi disimpan dalam %
                              gambar: X {boothTerpilih.x_pct}%, Y{' '}
                              {boothTerpilih.y_pct}%.
                            </p>

                            <div className="space-y-1.5">
                              <label htmlFor="denah-harga-sewa" className="font-semibold text-[#D6D0C7]">
                                Harga sewa
                              </label>
                              <div className="relative">
                                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9D968C]">
                                  Rp
                                </span>
                                <input
                                  id="denah-harga-sewa"
                                  type="number"
                                  min="0"
                                  step="25000"
                                  disabled={
                                    boothTerpilih.locked || pernahTerbit
                                  }
                                  value={boothTerpilih.price}
                                  onChange={(e) =>
                                    dispatch({
                                      type: 'UBAH_ATRIBUT_BOOTH',
                                      id: boothTerpilih.id,
                                      perubahan: {
                                        price: Math.round(
                                          Number(e.target.value) || 0
                                        ),
                                      },
                                    })
                                  }
                                  className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] pl-9 pr-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC] disabled:opacity-45 disabled:cursor-not-allowed"
                                />
                              </div>
                            </div>

                            <div className="space-y-2">
                              <p className="font-semibold text-[#D6D0C7]">
                                Fasilitas
                              </p>
                              <div
                                className={`flex flex-wrap gap-1.5 ${
                                  boothTerpilih.locked ? 'opacity-50' : ''
                                }`}
                              >
                                {(boothTerpilih.facilities || []).map(
                                  (f, idx) => (
                                    <span
                                      key={`${f}-${idx}`}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#23211E] border border-[#33302B] text-[11px] text-[#E6E1D8]"
                                    >
                                      <span>{labelFasilitas(f)}</span>
                                      {!boothTerpilih.locked && (
                                        <button
                                          type="button"
                                          aria-label={`Hapus fasilitas ${labelFasilitas(f)}`}
                                          onClick={() => hapusFasilitas(idx)}
                                          className="text-[#8C857B] hover:text-[#F5B7B7]"
                                        >
                                          ×
                                        </button>
                                      )}
                                    </span>
                                  )
                                )}

                                {!sedangTambahFasilitas && (
                                  <button
                                    type="button"
                                    disabled={boothTerpilih.locked}
                                    onClick={() =>
                                      setSedangTambahFasilitas(true)
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-[#181715] border border-dashed border-[#3D3830] text-[11px] text-[#B8B1A6] hover:border-[#E5D5BC] hover:text-[#F3EFEA] disabled:pointer-events-none transition"
                                  >
                                    + Tambah
                                  </button>
                                )}
                              </div>

                              {!boothTerpilih.locked &&
                                sedangTambahFasilitas && (
                                  <div className="flex gap-1.5 pt-1">
                                    <input
                                      type="text"
                                      value={fasilitasBaru}
                                      onChange={(e) =>
                                        setFasilitasBaru(e.target.value)
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          tambahFasilitas();
                                        }
                                      }}
                                      aria-label="Nama fasilitas baru"
                                      placeholder="Contoh: Dekat panggung"
                                      className="flex-1 rounded-lg bg-[#131312] border border-[#2C2A26] px-2.5 py-1.5 text-[11px] text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                                    />
                                    <button
                                      type="button"
                                      onClick={tambahFasilitas}
                                      className="px-2.5 py-1.5 rounded-lg bg-[#E5D5BC] text-[#171614] text-[11px] font-bold"
                                    >
                                      Ok
                                    </button>
                                  </div>
                                )}
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-[#9D968C] leading-relaxed">
                            Klik salah satu kotak booth di kanvas untuk melihat
                            status pengajuan, tenant terisi, atau mengubah
                            atributnya.
                          </p>
                        )}
                      </div>

                      {totalMasalah > 0 && (
                        <div className="rounded-2xl bg-[#2A1718] border border-[#5C292B] p-4 space-y-1.5">
                          <p className="text-xs font-bold text-[#F28B8B] flex items-center gap-1.5">
                            <span>⚠</span>
                            <span>{totalMasalah} masalah sebelum terbit</span>
                          </p>
                          <div className="space-y-1 text-[11px] text-[#D89B9B] leading-relaxed">
                            {daftarMasalah.map((msg, idx) => (
                              <p key={idx}>{msg}</p>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-2.5 text-xs">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={
                              state.present.length > 0
                                ? 'text-[#7ED9A4] font-bold'
                                : 'text-[#9D968C]'
                            }
                          >
                            {state.present.length > 0 ? '✓' : '○'}
                          </span>
                          <span
                            className={
                              state.present.length > 0
                                ? 'text-[#D6D0C7]'
                                : 'text-[#9D968C]'
                            }
                          >
                            Minimal 1 booth ({state.present.length} booth)
                          </span>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <span
                            className={
                              validasi.idKodeKembar.size === 0
                                ? 'text-[#7ED9A4] font-bold'
                                : 'text-[#E06C6C] font-bold'
                            }
                          >
                            {validasi.idKodeKembar.size === 0 ? '✓' : '!'}
                          </span>
                          <span
                            className={
                              validasi.idKodeKembar.size === 0
                                ? 'text-[#D6D0C7]'
                                : 'text-[#F5B7B7]'
                            }
                          >
                            Semua kode unik
                          </span>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <span
                            className={
                              validasi.idKeluarBatas.size === 0
                                ? 'text-[#7ED9A4] font-bold'
                                : 'text-[#E06C6C] font-bold'
                            }
                          >
                            {validasi.idKeluarBatas.size === 0 ? '✓' : '!'}
                          </span>
                          <span
                            className={
                              validasi.idKeluarBatas.size === 0
                                ? 'text-[#D6D0C7]'
                                : 'text-[#F5B7B7]'
                            }
                          >
                            Semua booth di dalam gambar
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-6">
                  {daftarModerasi.length === 0 ? (
                    <div className="rounded-2xl bg-[#181715] border border-[#2A2825] p-10 text-center space-y-2">
                      <p className="text-sm font-bold text-[#E8E3DA]">
                        Belum ada booth terkonfirmasi
                      </p>
                      <p className="text-xs text-[#8C857B] max-w-md mx-auto leading-relaxed">
                        Kustomisasi tampilan hanya tersedia setelah tenant
                        menyelesaikan pembayaran dan reservasinya terkonfirmasi.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {daftarModerasi.map((item) => {
                          const sedangDipilih =
                            boothTargetReset?.application_id ===
                            item.application_id;

                          return (
                            <div
                              key={item.application_id}
                              className={`rounded-2xl bg-[#181715] p-4 flex flex-col justify-between space-y-4 transition ${
                                sedangDipilih
                                  ? 'border-2 border-[#C84B4B] shadow-lg'
                                  : 'border border-[#2A2825]'
                              }`}
                            >
                              <div className="space-y-3.5">
                                <PratinjauBoothIsometrik
                                  template={item.template}
                                  warna={warnaBooth(
                                    item.has_customization === false
                                      ? null
                                      : item.color
                                  )}
                                  logoUrl={item.logo_url}
                                  kodeBooth={item.booth_code}
                                />

                                <div className="space-y-1">
                                  <h2 className="text-sm font-extrabold text-[#F5F2EC] truncate">
                                    {item.booth_code} · {item.business_name}
                                  </h2>
                                  <p className="text-[11px] text-[#8C857B]">
                                    {formatWaktuRelatif(item.updated_at)}
                                  </p>
                                </div>

                                <p
                                  className={`text-xs leading-relaxed break-words ${
                                    sedangDipilih
                                      ? 'text-[#F28B8B] font-semibold'
                                      : 'text-[#C5BEB3]'
                                  }`}
                                >
                                  Papan nama: &ldquo;
                                  {item.signboard_text ||
                                    item.business_name.toUpperCase()}
                                  &rdquo;
                                </p>
                              </div>

                              <div className="space-y-2 pt-1">
                                {sedangDipilih ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBoothTargetReset(null);
                                      setAlasanReset('');
                                    }}
                                    className="w-full py-2.5 px-3 rounded-xl bg-[#2E1A1B] border border-[#5B2B2D] text-[#F28B8B] text-xs font-bold hover:bg-[#3A2022] transition"
                                  >
                                    Reset ke bawaan
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setBoothPreview3D(item)}
                                      className="flex-1 text-center py-2.5 px-3 rounded-xl bg-[#22201E] border border-[#322F2C] text-xs font-bold text-[#E8E3DA] hover:bg-[#2B2825] transition"
                                    >
                                      Lihat di 3D
                                    </button>

                                    {isKetua && (
                                      <button
                                        type="button"
                                        title="Reset tampilan ke bawaan"
                                        onClick={() => {
                                          setBoothTargetReset(item);
                                          setAlasanReset('');
                                        }}
                                        className="px-3 py-2.5 rounded-xl bg-[#22201E] border border-[#322F2C] text-xs font-semibold text-[#B8B1A6] hover:border-[#C84B4B] hover:text-[#F28B8B] transition"
                                      >
                                        Reset
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {boothTargetReset && isKetua && (
                        <form
                          onSubmit={handleResetTampilanBooth}
                          className="rounded-2xl bg-[#261617] border border-[#5E282A] p-6 space-y-4"
                        >
                          <div className="space-y-1.5">
                            <h3 className="text-sm font-extrabold text-[#F59B9B] flex items-center gap-2">
                              <span>⚠</span>
                              <span>
                                Reset tampilan {boothTargetReset.booth_code} ·{' '}
                                {boothTargetReset.business_name}
                              </span>
                            </h3>
                            <p className="text-xs text-[#D69D9D] leading-relaxed">
                              Template, warna, logo, dan papan nama kembali ke
                              bawaan. Tenant mendapat notifikasi berisi alasanmu
                              dan masih bisa mengubahnya lagi sampai H-1.
                            </p>
                          </div>

                          <div className="space-y-1.5">
                            <label htmlFor="denah-alasan" className="block text-xs font-bold text-[#F3EFEA]">
                              Alasan (dikirim ke tenant)
                            </label>
                            <input
                              id="denah-alasan"
                              type="text"
                              required
                              value={alasanReset}
                              onChange={(e) => setAlasanReset(e.target.value)}
                              placeholder="Contoh: Emoji dan huruf kapital berlebihan di papan nama. Pakai nama usaha saja."
                              className="w-full rounded-xl bg-[#1A1313] border border-[#492527] px-4 py-3 text-xs text-[#F3EFEA] placeholder-[#8E6C6C] focus:outline-none focus:border-[#E06C6C]"
                            />
                          </div>

                          <div className="flex items-center gap-4 pt-1">
                            <button
                              type="button"
                              disabled={sedangResetTampilan}
                              onClick={() => {
                                setBoothTargetReset(null);
                                setAlasanReset('');
                              }}
                              className="px-4 py-2.5 rounded-xl bg-[#292323] border border-[#3E3434] text-xs font-bold text-[#E8E3DA] hover:bg-[#342C2C] transition"
                            >
                              Batal
                            </button>
                            <button
                              type="submit"
                              disabled={
                                sedangResetTampilan || !alasanReset.trim()
                              }
                              className="text-xs font-bold text-[#F28B8B] hover:underline disabled:opacity-40"
                            >
                              {sedangResetTampilan
                                ? 'Mereset tampilan...'
                                : 'Reset tampilan'}
                            </button>
                          </div>
                        </form>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <ModalBooth3D
          item={boothPreview3D}
          onClose={() => setBoothPreview3D(null)}
          bolehReset={isKetua}
          onPilihReset={(item) => {
            setBoothTargetReset(item);
            setAlasanReset('');
          }}
        />

        {modalPerubahan && konflikInfo && (
          <BingkaiDialog
            idJudul="judul-perubahan"
            onTutup={() => setModalPerubahan(false)}
            terkunci={sedangMuatUlang}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-[#1E1C19] border border-[#34302A] p-6 space-y-5 shadow-2xl">
              <div className="space-y-1.5">
                <h2
                  id="judul-perubahan"
                  className="text-lg font-extrabold text-[#F7F4EF]"
                >
                  Perubahan pada versi {konflikInfo.serverVersion}
                </h2>
                <p className="text-xs text-[#9D968C] leading-relaxed">
                  Disimpan oleh{' '}
                  <span className="font-bold text-[#F3EFEA]">
                    {konflikInfo.editorName}
                  </span>{' '}
                  saat kamu masih membuka versi {konflikInfo.localVersion}.
                </p>
              </div>

              <div className="rounded-xl bg-[#141312] border border-[#2A2824] p-4 max-h-60 overflow-y-auto space-y-2 text-xs text-[#D6D0C7]">
                {hitungRingkasanPerubahan().length > 0 ? (
                  hitungRingkasanPerubahan().map((item, i) => (
                    <p key={i} className="leading-relaxed">
                      {item}
                    </p>
                  ))
                ) : (
                  <p className="text-[#8C857B]">
                    Metadata atau susunan denah telah diperbarui ke versi{' '}
                    {konflikInfo.serverVersion} ({boothsTerbaruServer.length}{' '}
                    booth).
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setModalPerubahan(false)}
                  className="py-2.5 px-4 rounded-xl bg-[#272420] border border-[#38342E] text-xs font-semibold text-[#E8E3DA] hover:bg-[#312D28] transition"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={sedangMuatUlang}
                  onClick={handleMuatVersiTerbaru}
                  className="py-2.5 px-4 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
                >
                  {sedangMuatUlang ? 'Memuat...' : 'Muat versi terbaru'}
                </button>
              </div>
            </div>
          </BingkaiDialog>
        )}

        {isKetua && modalLahan && (
          <BingkaiDialog
            idJudul="judul-lahan"
            onTutup={() => setModalLahan(false)}
            terkunci={sedangSimpanLahan}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
          >
            <form
              onSubmit={handleSimpanUkuranLahan}
              className="w-full max-w-sm rounded-2xl bg-[#1E1C19] border border-[#34302A] p-6 space-y-4 shadow-2xl"
            >
              <div className="space-y-1">
                <h2
                  id="judul-lahan"
                  className="text-base font-extrabold text-[#F7F4EF]"
                >
                  Ukuran lahan asli
                </h2>
                <p className="text-xs text-[#9D968C]">
                  Digunakan untuk menghitung dimensi meter setiap booth.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="space-y-1.5">
                  <label htmlFor="denah-panjang-3" className="font-semibold text-[#D6D0C7]">
                    Panjang (m)
                  </label>
                  <input
                    id="denah-panjang-3"
                    type="number"
                    min="1"
                    required
                    value={lebarMeter}
                    onChange={(e) => setLebarMeter(e.target.value)}
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="denah-lebar-3" className="font-semibold text-[#D6D0C7]">
                    Lebar (m)
                  </label>
                  <input
                    id="denah-lebar-3"
                    type="number"
                    min="1"
                    required
                    value={panjangMeter}
                    onChange={(e) => setPanjangMeter(e.target.value)}
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={sedangSimpanLahan}
                  onClick={() => setModalLahan(false)}
                  className="py-2.5 px-4 rounded-xl bg-[#272420] border border-[#38342E] text-xs font-semibold text-[#E8E3DA]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={sedangSimpanLahan}
                  className="py-2.5 px-4 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold disabled:opacity-50"
                >
                  {sedangSimpanLahan ? 'Menyimpan...' : 'Simpan ukuran'}
                </button>
              </div>
            </form>
          </BingkaiDialog>
        )}

        {isKetua && modalTerbit && (
          <BingkaiDialog
            idJudul="judul-terbit"
            onTutup={() => setModalTerbit(false)}
            terkunci={sedangTerbit}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-[#1E1C19] border border-[#34302A] p-6 space-y-5 shadow-2xl">
              <div className="w-10 h-10 rounded-xl bg-[#2A2620] border border-[#3D372E] flex items-center justify-center text-[#E5D5BC]">
                <svg
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
                  <line x1="8" y1="2" x2="8" y2="18" />
                  <line x1="16" y1="6" x2="16" y2="22" />
                </svg>
              </div>

              <div className="space-y-2">
                <h2
                  id="judul-terbit"
                  className="text-xl font-extrabold text-[#F7F4EF] leading-snug"
                >
                  Terbitkan denah {acara.name}?
                </h2>
                <p className="text-xs text-[#A89F91] leading-relaxed">
                  Setelah terbit, tenant bisa melihat denah dan mengajukan booth.
                  Harga semua booth langsung terkunci dan tidak bisa diubah
                  lagi. Posisi dan ukuran booth yang belum punya pengajuan masih
                  bisa direvisi lewat Draf sampai ada persetujuan pertama.
                </p>
              </div>

              <div className="rounded-xl bg-[#151412] border border-[#2A2824] p-4 space-y-2.5 text-xs">
                <div className="flex items-center gap-2.5 text-[#D6D0C7]">
                  <span className="text-[#7ED9A4] font-bold">✓</span>
                  <span>
                    {state.present.length} booth siap: ukuran{' '}
                    {ukuranBoothBawaan}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 text-[#D6D0C7]">
                  <span className="text-[#7ED9A4] font-bold">✓</span>
                  <span>
                    Tidak ada booth bertabrakan atau di luar lahan
                  </span>
                </div>

                <div className="flex items-center gap-2.5 text-[#D6D0C7]">
                  <span className="text-[#7ED9A4] font-bold">✓</span>
                  <span>
                    Pendaftaran dibuka{' '}
                    {formatRentangTanggal(
                      acara.registration_opens_at,
                      acara.registration_closes_at,
                      'jadwal belum diatur'
                    )}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={sedangTerbit}
                  onClick={() => setModalTerbit(false)}
                  className="py-2.5 px-4 rounded-xl bg-[#272420] border border-[#38342E] text-xs font-semibold text-[#E8E3DA] hover:bg-[#312D28] transition"
                >
                  Periksa lagi
                </button>
                <button
                  type="button"
                  disabled={sedangTerbit}
                  onClick={handleTerbitkan}
                  className="py-2.5 px-4 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-40 transition"
                >
                  {sedangTerbit ? 'Menerbitkan...' : 'Terbitkan denah'}
                </button>
              </div>
            </div>
          </BingkaiDialog>
        )}
      </div>
      <PopupGalat pesan={pesan} onTutup={() => setPesan(null)} />
    </KetuaLayout>
  );
}