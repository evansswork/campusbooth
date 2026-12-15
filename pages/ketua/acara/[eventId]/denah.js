import { useEffect, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import {
  denahReducer,
  buatStateAwalDenah,
  validasiBooths,
} from '../../../../components/ketua/denahReducer';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';
import { BUCKET, PATH, linkPublik, cekFile } from '@/lib/storage';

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
      .select(
        'role, can_edit_map, can_verify_payment, events(id, slug, name, status, start_date, end_date)'
      )
      .eq('user_id', userId),
  ]);

  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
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

  if (!member || (member.role !== 'ketua' && !member.can_edit_map)) {
    return {
      redirect: {
        destination: `/ketua/acara/${acara.slug || acara.id}`,
        permanent: false,
      },
    };
  }

  // Sesuai enum public.application_status pada Migrasi 5
  const STATUS_MENUNGGU = ['submitted'];
  const STATUS_DISETUJUI = ['awaiting_payment', 'payment_review', 'confirmed'];

  const [{ data: booths }, { data: pengajuanAktif }] = await Promise.all([
    supabase
      .from('booths')
      .select('*')
      .eq('event_id', acara.id)
      .order('code', { ascending: true }),
    supabase
      .from('applications')
      .select('id, booth_id, status')
      .eq('event_id', acara.id)
      .in('status', [...STATUS_MENUNGGU, ...STATUS_DISETUJUI]),
  ]);

  const hitunganMenungguPerBooth = {};
  const boothSudahDisetujui = new Set();

  (pengajuanAktif || []).forEach((a) => {
    if (!a.booth_id) return;
    if (STATUS_MENUNGGU.includes(a.status)) {
      hitunganMenungguPerBooth[a.booth_id] =
        (hitunganMenungguPerBooth[a.booth_id] || 0) + 1;
    } else if (STATUS_DISETUJUI.includes(a.status)) {
      boothSudahDisetujui.add(a.booth_id);
    }
  });

  const boothsDenganKunci = (booths || []).map((b) => {
    const jumlahMenunggu = hitunganMenungguPerBooth[b.id] || 0;
    const sudahTerisi = boothSudahDisetujui.has(b.id);

    return {
      ...b,
      pending_count: jumlahMenunggu,
      is_booked: sudahTerisi,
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
      profil: profil || { full_name: 'Ketua', email: claims.email || '' },
      boothsAwal: boothsDenganKunci,
      urlGambarDenah,
      totalPengajuanTersimpan: (pengajuanAktif || []).length,
    },
  };
}

function formatRentangPendek(startStr, endStr) {
  if (!startStr) return 'jadwal belum diatur';
  const s = new Date(startStr);
  const e = endStr ? new Date(endStr) : s;
  if (Number.isNaN(s.getTime())) return 'jadwal belum diatur';

  const tglS = s.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
  });
  const tglE = e.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `${tglS} – ${tglE}`;
}

export default function DenahPage({
  acara: acaraAwal,
  acaraSaya,
  member,
  profil,
  boothsAwal,
  urlGambarDenah: urlAwal,
  totalPengajuanTersimpan = 0,
}) {
  const router = useRouter();
  const kanvasRef = useRef(null);

  const [acara, setAcara] = useState(acaraAwal);
  const [urlGambar, setUrlGambar] = useState(urlAwal);
  const [state, dispatch] = useReducer(
    denahReducer,
    boothsAwal,
    buatStateAwalDenah
  );

  // State K10 (Langkah awal: Siapkan denah)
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
  const [sedangSimpan, setSedangSimpan] = useState(false);
  const [sedangTerbit, setSedangTerbit] = useState(false);
  const [modalTerbit, setModalTerbit] = useState(false);
  const [pesan, setPesan] = useState(null);
  const [sedangTambahFasilitas, setSedangTambahFasilitas] = useState(false);
  const [fasilitasBaru, setFasilitasBaru] = useState('');

  // State K18: Konflik versi denah antar panitia
  const [konflikInfo, setKonflikInfo] = useState(null);
  const [modalPerubahan, setModalPerubahan] = useState(false);
  const [boothsTerbaruServer, setBoothsTerbaruServer] = useState([]);
  const [sedangMuatUlang, setSedangMuatUlang] = useState(false);

  const validasi = validasiBooths(state.present);
  const boothTerpilih =
    state.present.find((b) => b.id === state.selectedId) || null;

  // Sesuai kolom Migrasi 5: status = 'published' atau first_published_at terisi
  const pernahTerbit = Boolean(
    acara.status === 'published' ||
      acara.first_published_at ||
      acara.first_approved_at ||
      totalPengajuanTersimpan > 0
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
  }, []);

  async function periksaVersiTerbaruServer(versiServerHint = null) {
    try {
      const supabase = createClient();
      const { data: ev } = await supabase
        .from('events')
        .select('map_version')
        .eq('id', acara.id)
        .single();

      const versiLokal = acara.map_version ?? 1;
      const versiServer = versiServerHint ?? ev?.map_version ?? versiLokal;

      if (versiServer <= versiLokal) return;

      let namaEditor = 'Panitia lain';
      const { data: rekanLain } = await supabase
        .from('event_members')
        .select('user_id, profiles(full_name)')
        .eq('event_id', acara.id)
        .neq('user_id', profil?.id || '')
        .limit(1);

      const namaRekan = rekanLain?.[0]?.profiles?.full_name;
      if (namaRekan) {
        namaEditor = namaRekan.split(' ')[0];
      }

      const { data: boothsServer } = await supabase
        .from('booths')
        .select('*')
        .eq('event_id', acara.id)
        .order('code', { ascending: true });

      setBoothsTerbaruServer(boothsServer || []);
      setKonflikInfo({
        editorName: namaEditor,
        serverVersion: versiServer,
        localVersion: versiLokal,
      });
    } catch (_) {
      setKonflikInfo((prev) =>
        prev || {
          editorName: 'Panitia lain',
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
          if (baru.map_version && baru.map_version > versiLokal) {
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
    try {
      await router.replace(router.asPath);
      setKonflikInfo(null);
      setModalPerubahan(false);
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

  async function prosesUploadKeSupabase(file) {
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

    const { data: acaraUpdated, error: updateErr } = await supabase
      .from('events')
      .update({
        map_image_path: filePath,
        map_width_px: dimensi.width,
        map_height_px: dimensi.height,
        area_width_m: Number(lebarMeter) || 40,
        area_length_m: Number(panjangMeter) || 25,
      })
      .eq('id', acara.id)
      .select('*')
      .single();

    if (updateErr) throw updateErr;

    const urlBaru = linkPublik(supabase, BUCKET.DENAH, filePath);
    setAcara(acaraUpdated);
    setUrlGambar(urlBaru);
    return urlBaru;
  }

  async function handleUploadDenah(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setSedangUpload(true);
    setPesan(null);

    try {
      await prosesUploadKeSupabase(file);
      setPesan({ jenis: 'sukses', teks: 'Gambar denah berhasil diunggah.' });
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal mengunggah gambar denah.',
      });
    } finally {
      setSedangUpload(false);
    }
  }

  function handlePilihFileK10(file) {
    if (!file) return;
    const errorFile = cekFile(BUCKET.DENAH, file);
    if (errorFile) {
      setPesan({ jenis: 'error', teks: errorFile });
      return;
    }
    setPesan(null);
    setFileK10(file);
    setPratinjauK10(URL.createObjectURL(file));
  }

  async function handleMulaiMenggambarK10() {
    if (!fileK10) return;
    setSedangUpload(true);
    setPesan(null);

    try {
      await prosesUploadKeSupabase(fileK10);
      setFileK10(null);
      setPratinjauK10(null);
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal menyimpan pengaturan awal denah.',
      });
    } finally {
      setSedangUpload(false);
    }
  }

  async function handleSimpanUkuranLahan(e) {
    e.preventDefault();
    const w = Math.max(1, Number(lebarMeter) || 40);
    const l = Math.max(1, Number(panjangMeter) || 25);
    setLebarMeter(w);
    setPanjangMeter(l);
    setModalLahan(false);

    try {
      const supabase = createClient();
      const { data: acaraUpdated } = await supabase
        .from('events')
        .update({ area_width_m: w, area_length_m: l })
        .eq('id', acara.id)
        .select('*')
        .single();
      if (acaraUpdated) setAcara(acaraUpdated);
    } catch (_) {
      // Tetap gunakan ukuran lokal
    }
  }

  function mulaiInteraksiKanvas(e, booth, mode) {
    e.stopPropagation();
    dispatch({ type: 'PILIH_BOOTH', id: booth.id });

    if (booth.locked || !kanvasRef.current) return;

    const rect = kanvasRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const awal = { ...booth };
    let terakhir = { ...booth };

    function onPointerMove(ev) {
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

    function onPointerUp() {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);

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
      }
    }

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  }

  async function handleSimpanDraf() {
    if (validasi.adaError || totalMasalah > 0) {
      setPesan({
        jenis: 'error',
        teks: 'Perbaiki booth yang bertumpuk, keluar batas, atau berkode kembar sebelum menyimpan.',
      });
      return;
    }

    if (konflikInfo) {
      setPesan({
        jenis: 'error',
        teks: `Muat versi terbaru (versi ${konflikInfo.serverVersion}) terlebih dahulu agar perubahan ${konflikInfo.editorName} tidak tertimpa.`,
      });
      return;
    }

    setSedangSimpan(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const payloadBooths = state.present.map((b) => ({
        id: String(b.id).startsWith('tmp-') ? null : b.id,
        code: b.code.trim(),
        x_pct: b.x_pct,
        y_pct: b.y_pct,
        w_pct: b.w_pct,
        h_pct: b.h_pct,
        price: Math.round(Number(b.price) || 0),
        facilities: b.facilities || [],
      }));

      const { data, error } = await supabase.rpc('save_map', {
        p_event_id: acara.id,
        p_expected_version: acara.map_version ?? 1,
        p_booths: payloadBooths,
      });

      if (error) {
        if (
          error.message?.toLowerCase().includes('version') ||
          error.message?.toLowerCase().includes('conflict')
        ) {
          await periksaVersiTerbaruServer();
          return;
        }
        throw error;
      }

      const versiBaru =
        typeof data === 'number'
          ? data
          : data?.map_version ?? (acara.map_version ?? 1) + 1;

      setAcara((prev) => ({ ...prev, map_version: versiBaru }));
      dispatch({ type: 'TANDAI_TERSIMPAN' });
      setPesan({ jenis: 'sukses', teks: 'Perubahan denah berhasil disimpan.' });
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal menyimpan draf denah.',
      });
    } finally {
      setSedangSimpan(false);
    }
  }

  async function handleTerbitkan() {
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
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal menerbitkan acara.',
      });
    } finally {
      setSedangTerbit(false);
    }
  }

  function tambahFasilitas() {
    if (!boothTerpilih || boothTerpilih.locked || !fasilitasBaru.trim()) return;
    const daftarBaru = [
      ...(boothTerpilih.facilities || []),
      fasilitasBaru.trim(),
    ];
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
    member?.role === 'ketua' &&
    acara.status !== 'published' &&
    !state.dirty &&
    state.present.length > 0 &&
    !validasi.adaError &&
    totalMasalah === 0 &&
    !konflikInfo;

  const ukuranLahanValidK10 =
    Number(lebarMeter) > 0 && Number(panjangMeter) > 0;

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
        <div className="max-w-[1320px] mx-auto space-y-5">
          {/* =============================================================== */}
          {/* KONDISI 1: K10 — EDITOR DENAH, LANGKAH AWAL (BELUM ADA GAMBAR)  */}
          {/* =============================================================== */}
          {!urlGambar ? (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5 text-[11px] font-bold tracking-[0.14em] uppercase text-[#C9A97A]">
                  <span>
                    {member?.role === 'ketua' ? 'KETUA ACARA' : 'PANITIA'} ·{' '}
                    {acara.name}
                  </span>
                  <span className="w-7 h-[1px] bg-[#463F35]" />
                </div>
                <h1 className="text-3xl md:text-[34px] font-extrabold tracking-tight text-[#F7F4EF]">
                  Siapkan denah
                </h1>
                <p className="text-xs text-[#8C857B]">
                  Dua langkah sebelum kamu bisa menggambar booth: unggah foto
                  lahan, lalu isi ukuran aslinya.
                </p>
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
                          PNG atau JPG, maks 5 MB. Foto dari atas paling mudah
                          dipakai: drone, denah gedung, atau sketsa yang difoto
                          lurus.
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
                        Dipakai untuk skala: 1 kotak grid = 1 meter. Booth tidak
                        bisa digambar di luar lahan.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="space-y-1.5">
                        <label className="font-semibold text-[#D6D0C7]">
                          Panjang (m)
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={lebarMeter}
                          onChange={(e) => setLebarMeter(e.target.value)}
                          placeholder="Masukkan panjang"
                          className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="font-semibold text-[#D6D0C7]">
                          Lebar (m)
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={panjangMeter}
                          onChange={(e) => setPanjangMeter(e.target.value)}
                          placeholder="Masukkan lebar"
                          className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="font-semibold text-[#D6D0C7]">
                        Ukuran booth bawaan
                      </label>
                      <input
                        type="text"
                        value={ukuranBoothBawaan}
                        onChange={(e) => setUkuranBoothBawaan(e.target.value)}
                        placeholder="Masukkan ukuran booth bawaan"
                        className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                      />
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="font-semibold text-[#D6D0C7]">
                        Harga bawaan per booth
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="50000"
                        value={hargaBawaan}
                        onChange={(e) => setHargaBawaan(e.target.value)}
                        placeholder="Masukkan harga bawaan per booth"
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
                            fileK10 ? 'text-[#D6D0C7]' : 'text-[#7D766D]'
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
                              : 'text-[#7D766D]'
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
                        !fileK10 || !ukuranLahanValidK10 || sedangUpload
                      }
                      onClick={handleMulaiMenggambarK10}
                      className="w-full py-3 px-4 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:bg-[#5E584F] disabled:text-[#24211D] transition"
                    >
                      {sedangUpload
                        ? 'Mengunggah denah...'
                        : 'Mulai menggambar booth'}
                    </button>
                    {!fileK10 && (
                      <p className="text-[11px] text-[#7D766D]">
                        Aktif setelah foto denah diunggah.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ============================================================= */
            /* KONDISI 2: KANVAS EDITOR DENAH UTAMA (K11, K18, K19)          */
            /* ============================================================= */
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-[28px] font-extrabold tracking-tight text-[#F7F4EF]">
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

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleSimpanDraf}
                    disabled={
                      sedangSimpan ||
                      validasi.adaError ||
                      totalMasalah > 0 ||
                      Boolean(konflikInfo)
                    }
                    className="px-4 py-2.5 rounded-xl bg-[#242220] border border-[#34312E] text-[#F3EFEA] text-xs font-semibold hover:bg-[#2E2B28] disabled:opacity-40 transition"
                  >
                    {sedangSimpan ? 'Menyimpan...' : 'Simpan draf'}
                  </button>
                  {member?.role === 'ketua' && (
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
              </div>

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
                        {konflikInfo.editorName} baru menyimpan versi baru denah
                        (versi {konflikInfo.serverVersion})
                      </p>
                      <p className="text-xs text-[#D6B0BD] leading-relaxed">
                        Kamu masih mengedit versi {konflikInfo.localVersion}.
                        Muat versi terbaru dulu supaya perubahanmu tidak
                        menimpa milik {konflikInfo.editorName}. Perubahanmu yang
                        belum disimpan bisa diterapkan ulang setelahnya.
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
                    onClick={() => dispatch({ type: 'PILIH_BOOTH', id: null })}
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
                    onClick={() => dispatch({ type: 'TAMBAH_BOOTH' })}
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
                      dispatch({ type: 'HAPUS_BOOTH', id: boothTerpilih.id })
                    }
                    disabled={!boothTerpilih || boothTerpilih.locked}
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

                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] text-xs font-medium hover:border-[#4A4640] cursor-pointer transition">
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
                      {sedangUpload ? 'Mengunggah...' : 'Ganti gambar denah'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={handleUploadDenah}
                      disabled={sedangUpload}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setModalLahan(true)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] text-xs font-medium hover:border-[#4A4640] transition"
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
                        const keluarBatas = validasi.idKeluarBatas.has(b.id);
                        const kodeKembar = validasi.idKodeKembar.has(b.id);
                        const bermasalah =
                          bertumpuk || keluarBatas || kodeKembar;
                        const sedangDiajukan = (b.pending_count || 0) > 0;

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
                              b.locked ? 'cursor-pointer' : 'cursor-move'
                            } ${
                              terpilih
                                ? 'bg-[#1D1C1A]/95 border-2 border-[#E5D5BC] text-[#F7F4EF] shadow-lg z-30'
                                : bermasalah
                                ? 'bg-[#1D2D26]/95 border-2 border-[#E05252] text-[#F5B7B7] z-20'
                                : 'bg-[#193027]/95 border border-[#2C4F41] text-[#F3EFEA] hover:border-[#8C857B] z-10'
                            }`}
                          >
                            {terpilih && bertumpuk && (
                              <div className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 rounded-md bg-[#E04F4F] text-white text-[10px] font-bold shadow-md flex items-center gap-1 pointer-events-none">
                                <span>⚠</span>
                                <span>
                                  Bertumpuk dengan {lawanTumpuk || 'booth lain'}
                                </span>
                              </div>
                            )}

                            {!(terpilih && bertumpuk) && sedangDiajukan && (
                              <div className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-0.5 rounded-full bg-[#1F273B] border border-[#324061] text-[#A8BDF0] text-[10px] font-bold shadow pointer-events-none">
                                Diajukan
                              </div>
                            )}

                            <span className="text-xs font-extrabold leading-tight truncate max-w-full">
                              {b.code || '?'}
                            </span>
                            <span className="text-[10px] text-[#B8B1A6] leading-tight mt-0.5 truncate max-w-full">
                              {lebarBoothM}×{panjangBoothM} m
                            </span>

                            {!b.locked && (
                              <div
                                onPointerDown={(e) =>
                                  mulaiInteraksiKanvas(e, b, 'resize')
                                }
                                title="Tarik untuk mengubah ukuran"
                                className="absolute -bottom-1 -right-1 w-3 h-3 rounded-sm bg-[#E5D5BC] border border-[#171715] cursor-nwse-resize"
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
                        {boothTerpilih.locked && (
                          <div className="rounded-xl bg-[#1A202E] border border-[#2C374F] p-3.5 space-y-1.5">
                            <p className="text-xs font-bold text-[#95B4F0]">
                              {(boothTerpilih.pending_count || 0) > 0
                                ? `${boothTerpilih.code || 'Booth'} punya ${boothTerpilih.pending_count} pengajuan menunggu`
                                : `${boothTerpilih.code || 'Booth'} sudah terisi tenant`}
                            </p>
                            <p className="text-[11px] text-[#B4C4E4] leading-relaxed">
                              Posisi, ukuran, fasilitas, dan penghapusan dikunci
                              {(boothTerpilih.pending_count || 0) > 0
                                ? ' sampai pengajuannya diputuskan.'
                                : ' karena booth sudah disetujui untuk tenant.'}{' '}
                              Harga sudah terkunci sejak denah pertama kali terbit.
                            </p>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <label className="font-semibold text-[#D6D0C7]">
                            Kode booth
                          </label>
                          <input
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
                            <label className="font-semibold text-[#D6D0C7]">
                              Lebar
                            </label>
                            <div className="relative">
                              <input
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
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7D766D]">
                                m
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <label className="font-semibold text-[#D6D0C7]">
                              Panjang
                            </label>
                            <div className="relative">
                              <input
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
                                    ((m / panjangLahanAktif) * 100).toFixed(2)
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
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7D766D]">
                                m
                              </span>
                            </div>
                          </div>
                        </div>

                        <p className="text-[11px] text-[#7D766D] leading-relaxed">
                          Ukuran meter dihitung dari lahan {lebarLahanAktif} ×{' '}
                          {panjangLahanAktif} m. Posisi disimpan dalam % gambar:
                          X {boothTerpilih.x_pct}%, Y {boothTerpilih.y_pct}%.
                        </p>

                        <div className="space-y-1.5">
                          <label className="font-semibold text-[#D6D0C7]">
                            Harga sewa
                          </label>
                          <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7D766D]">
                              Rp
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="25000"
                              disabled={boothTerpilih.locked || pernahTerbit}
                              value={boothTerpilih.price}
                              onChange={(e) =>
                                dispatch({
                                  type: 'UBAH_ATRIBUT_BOOTH',
                                  id: boothTerpilih.id,
                                  perubahan: {
                                    price: Math.round(Number(e.target.value) || 0),
                                  },
                                })
                              }
                              className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] pl-9 pr-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC] disabled:opacity-45 disabled:cursor-not-allowed"
                            />
                          </div>
                        </div>

                        <div className="space-y-2">
                          <label className="font-semibold text-[#D6D0C7]">
                            Fasilitas
                          </label>
                          <div
                            className={`flex flex-wrap gap-1.5 ${
                              boothTerpilih.locked ? 'opacity-50' : ''
                            }`}
                          >
                            {(boothTerpilih.facilities || []).map((f, idx) => (
                              <span
                                key={`${f}-${idx}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#23211E] border border-[#33302B] text-[11px] text-[#E6E1D8]"
                              >
                                <span>{f}</span>
                                {!boothTerpilih.locked && (
                                  <button
                                    type="button"
                                    onClick={() => hapusFasilitas(idx)}
                                    className="text-[#8C857B] hover:text-[#F5B7B7]"
                                  >
                                    ×
                                  </button>
                                )}
                              </span>
                            ))}

                            {!sedangTambahFasilitas && (
                              <button
                                type="button"
                                disabled={boothTerpilih.locked}
                                onClick={() => setSedangTambahFasilitas(true)}
                                className="px-2.5 py-1 rounded-lg bg-[#181715] border border-dashed border-[#3D3830] text-[11px] text-[#B8B1A6] hover:border-[#E5D5BC] hover:text-[#F3EFEA] disabled:pointer-events-none transition"
                              >
                                + Tambah
                              </button>
                            )}
                          </div>

                          {!boothTerpilih.locked && sedangTambahFasilitas && (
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
                                placeholder="Contoh: Listrik 900 W"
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
                      <p className="text-xs text-[#7D766D] leading-relaxed">
                        Klik salah satu kotak booth di kanvas untuk mengubah
                        kode, ukuran, harga sewa, atau fasilitasnya.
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
                            : 'text-[#7D766D]'
                        }
                      >
                        {state.present.length > 0 ? '✓' : '○'}
                      </span>
                      <span
                        className={
                          state.present.length > 0
                            ? 'text-[#D6D0C7]'
                            : 'text-[#7D766D]'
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
          )}
        </div>

        {/* MODAL K18 */}
        {modalPerubahan && konflikInfo && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-[#1E1C19] border border-[#34302A] p-6 space-y-5 shadow-2xl">
              <div className="space-y-1.5">
                <h2 className="text-lg font-extrabold text-[#F7F4EF]">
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
          </div>
        )}

        {/* MODAL LAHAN */}
        {modalLahan && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4">
            <form
              onSubmit={handleSimpanUkuranLahan}
              className="w-full max-w-sm rounded-2xl bg-[#1E1C19] border border-[#34302A] p-6 space-y-4 shadow-2xl"
            >
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[#F7F4EF]">
                  Ukuran lahan asli
                </h2>
                <p className="text-xs text-[#9D968C]">
                  Digunakan untuk menghitung dimensi meter setiap booth.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="space-y-1.5">
                  <label className="font-semibold text-[#D6D0C7]">
                    Panjang (m)
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={lebarMeter}
                    onChange={(e) => setLebarMeter(e.target.value)}
                    className="w-full rounded-xl bg-[#131312] border border-[#2C2A26] px-3.5 py-2.5 text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-semibold text-[#D6D0C7]">
                    Lebar (m)
                  </label>
                  <input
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
                  onClick={() => setModalLahan(false)}
                  className="py-2.5 px-4 rounded-xl bg-[#272420] border border-[#38342E] text-xs font-semibold text-[#E8E3DA]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="py-2.5 px-4 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold"
                >
                  Simpan ukuran
                </button>
              </div>
            </form>
          </div>
        )}

        {/* MODAL K11 */}
        {modalTerbit && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4">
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
                <h2 className="text-xl font-extrabold text-[#F7F4EF] leading-snug">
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
                    {formatRentangPendek(
                      acara.registration_opens_at,
                      acara.registration_closes_at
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
          </div>
        )}
      </div>
    </KetuaLayout>
  );
}