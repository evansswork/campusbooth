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

  if (!member || (member.role !== 'ketua' && !member.can_edit_map)) {
    return {
      redirect: {
        destination: `/ketua/acara/${acara.slug || acara.id}`,
        permanent: false,
      },
    };
  }

  const [{ data: booths }, { data: pengajuanAktif }] = await Promise.all([
    supabase
      .from('booths')
      .select('*')
      .eq('event_id', acara.id)
      .order('code', { ascending: true }),
    supabase
      .from('applications')
      .select('booth_id')
      .eq('event_id', acara.id)
      .not('status', 'in', '("rejected","cancelled","withdrawn")'),
  ]);

  const boothTerkunci = new Set(
    (pengajuanAktif || []).map((a) => a.booth_id).filter(Boolean)
  );

  const boothsDenganKunci = (booths || []).map((b) => ({
    ...b,
    locked: boothTerkunci.has(b.id) || b.status !== 'available',
  }));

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
    },
  };
}

function formatRupiah(nilai) {
  return new Intl.NumberFormat('id-ID').format(Number(nilai) || 0);
}

export default function DenahPage({
  acara: acaraAwal,
  acaraSaya,
  member,
  profil,
  boothsAwal,
  urlGambarDenah: urlAwal,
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

  const [lebarMeter, setLebarMeter] = useState(acaraAwal.area_width_m || 40);
  const [panjangMeter, setPanjangMeter] = useState(
    acaraAwal.area_length_m || 25
  );
  const [zoom, setZoom] = useState(100);
  const [modalLahan, setModalLahan] = useState(false);
  const [sedangUpload, setSedangUpload] = useState(false);
  const [sedangSimpan, setSedangSimpan] = useState(false);
  const [sedangTerbit, setSedangTerbit] = useState(false);
  const [modalTerbit, setModalTerbit] = useState(false);
  const [konflikVersi, setKonflikVersi] = useState(false);
  const [pesan, setPesan] = useState(null);
  const [sedangTambahFasilitas, setSedangTambahFasilitas] = useState(false);
  const [fasilitasBaru, setFasilitasBaru] = useState('');

  const validasi = validasiBooths(state.present);
  const boothTerpilih =
    state.present.find((b) => b.id === state.selectedId) || null;


  const pasanganBertumpuk = [];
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
        }
      }
    }
    
  const totalMasalah =
  pasanganBertumpuk.length +
  validasi.idKeluarBatas.size +
  validasi.idKodeKembar.size;

  const daftarMasalah = [];
  pasanganBertumpuk.forEach(([a, b]) => {
    // Prioritaskan menampilkan kode booth yang sedang dipilih/digeser di depan
    const [utama, lawan] = b.id === state.selectedId ? [b, a] : [a, b];
    daftarMasalah.push(
      `${utama.code || 'Booth'} bertumpuk dengan ${lawan.code || 'booth lain'}.`
    );
  });
  state.present.forEach((b) => {
    if (validasi.idKeluarBatas.has(b.id)) {
      daftarMasalah.push(`${b.code || 'Booth'} keluar dari batas gambar denah.`);
    }
    if (validasi.idKodeKembar.has(b.id)) {
      daftarMasalah.push(`Kode booth "${b.code}" digunakan lebih dari satu kali.`);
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

  async function handleUploadDenah(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    const errorFile = cekFile(BUCKET.DENAH, file);
    if (errorFile) {
      setPesan({ jenis: 'error', teks: errorFile });
      return;
    }

    setSedangUpload(true);
    setPesan(null);

    try {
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

      setAcara(acaraUpdated);
      setUrlGambar(linkPublik(supabase, BUCKET.DENAH, filePath));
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
      // Tetap gunakan ukuran lokal jika belum tersimpan ke server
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
    if (validasi.adaError) {
      setPesan({
        jenis: 'error',
        teks: 'Perbaiki booth yang bertumpuk, keluar batas, atau berkode kembar sebelum menyimpan.',
      });
      return;
    }

    setSedangSimpan(true);
    setPesan(null);
    setKonflikVersi(false);

    try {
      const supabase = createClient();
      const payloadBooths = state.present.map((b) => ({
        id: String(b.id).startsWith('tmp-') ? null : b.id,
        code: b.code.trim(),
        x_pct: b.x_pct,
        y_pct: b.y_pct,
        w_pct: b.w_pct,
        h_pct: b.h_pct,
        price: Number(b.price) || 0,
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
          setKonflikVersi(true);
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

      setAcara((prev) => ({ ...prev, status: 'published' }));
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
    if (!boothTerpilih || !fasilitasBaru.trim()) return;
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
    if (!boothTerpilih) return;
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
    !validasi.adaError;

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
          {/* Header Judul + Tombol Utama */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[28px] font-extrabold tracking-tight text-[#F7F4EF]">
                Editor denah
              </h1>
              <span className="px-3 py-1 rounded-full text-xs font-medium bg-[#22201E] border border-[#322F2C] text-[#B8B1A6]">
                {acara.status === 'published'
                  ? 'Terbit · publik'
                  : 'Draf · belum terbit'}
              </span>
            </div>

            {urlGambar && (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSimpanDraf}
                  disabled={sedangSimpan || validasi.adaError}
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
            )}
          </div>

          {/* Toolbar Figma */}
          {urlGambar && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* Tombol Pilih */}
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'PILIH_BOOTH', id: null })}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#27231E] border border-[#C9A97A] text-[#F3EFEA] text-xs font-medium hover:bg-[#302B25] transition"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 18 18" fill="none">
                    <path d="M3 2.25H6.75C7.16421 2.25 7.5 2.58579 7.5 3V6.75C7.5 7.16421 7.16421 7.5 6.75 7.5H3C2.58579 7.5 2.25 7.16421 2.25 6.75V3C2.25 2.58579 2.58579 2.25 3 2.25Z" stroke="#B9B2A7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M11.25 2.25H15C15.4142 2.25 15.75 2.58579 15.75 3V6.75C15.75 7.16421 15.4142 7.5 15 7.5H11.25C10.8358 7.5 10.5 7.16421 10.5 6.75V3C10.5 2.58579 10.8358 2.25 11.25 2.25Z" stroke="#B9B2A7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M11.25 10.5H15C15.4142 10.5 15.75 10.8358 15.75 11.25V15C15.75 15.4142 15.4142 15.75 15 15.75H11.25C10.8358 15.75 10.5 15.4142 10.5 15V11.25C10.5 10.8358 10.8358 10.5 11.25 10.5Z" stroke="#B9B2A7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M3 10.5H6.75C7.16421 10.5 7.5 10.8358 7.5 11.25V15C7.5 15.4142 7.16421 15.75 6.75 15.75H3C2.58579 15.75 2.25 15.4142 2.25 15V11.25C2.25 10.8358 2.58579 10.5 3 10.5Z" stroke="#B9B2A7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span>Pilih</span>
                </button>

                {/* + Tambah booth */}
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'TAMBAH_BOOTH' })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] text-xs font-medium hover:border-[#4A4640] transition"
                >
                  <span className="text-sm leading-none">+</span>
                  <span>Tambah booth</span>
                </button>

                {/* Hapus booth terpilih */}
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

                {/* Undo */}
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'UNDO' })}
                  disabled={state.past.length === 0}
                  title="Urungkan (Ctrl+Z)"
                  className="p-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] hover:border-[#4A4640] disabled:opacity-35 transition"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M9 14L4 9l5-5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>

                {/* Redo */}
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'REDO' })}
                  disabled={state.future.length === 0}
                  title="Ulangi (Ctrl+Shift+Z)"
                  className="p-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] hover:border-[#4A4640] disabled:opacity-35 transition"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M15 14l5-5-5-5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5v0A5.5 5.5 0 0 0 9.5 20H13" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>      

                {/* Ganti gambar denah */}
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] text-xs font-medium hover:border-[#4A4640] cursor-pointer transition">
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 18 18" fill="none">
                    <path d="M3.75 2.25H14.25C15.0784 2.25 15.75 2.92157 15.75 3.75V14.25C15.75 15.0784 15.0784 15.75 14.25 15.75H3.75C2.92157 15.75 2.25 15.0784 2.25 14.25V3.75C2.25 2.92157 2.92157 2.25 3.75 2.25Z" stroke="#B9B2A7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M8.25 6.75C8.25 7.57843 7.57843 8.25 6.75 8.25C5.92157 8.25 5.25 7.57843 5.25 6.75C5.25 5.92157 5.92157 5.25 6.75 5.25C7.57843 5.25 8.25 5.92157 8.25 6.75Z" stroke="#B9B2A7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M15.75 11.25L13.4355 8.93552C13.1542 8.65431 12.7727 8.49634 12.375 8.49634C11.9773 8.49634 11.5958 8.65431 11.3145 8.93552L4.5 15.75" stroke="#B9B2A7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span>{sedangUpload ? 'Mengunggah...' : 'Ganti gambar denah'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={handleUploadDenah}
                    disabled={sedangUpload}
                    className="hidden"
                  />
                </label>

                {/* Lahan 40 x 25 m */}
                <button
                  type="button"
                  onClick={() => setModalLahan(true)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1D1C1A] border border-[#2E2C29] text-[#E6E1D8] text-xs font-medium hover:border-[#4A4640] transition"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 18 18" fill="none">
                    <path d="M10.5795 4.1647C10.7877 4.26874 11.0173 4.3229 11.25 4.3229C11.4827 4.3229 11.7123 4.26874 11.9205 4.1647L14.6648 2.7922C14.7792 2.73502 14.9063 2.70806 15.0341 2.71388C15.1619 2.7197 15.2861 2.7581 15.3948 2.82545C15.5036 2.89279 15.5933 2.98684 15.6555 3.09864C15.7177 3.21044 15.7502 3.33628 15.75 3.4642V13.0372C15.7499 13.1764 15.7111 13.3129 15.6378 13.4313C15.5646 13.5498 15.4598 13.6455 15.3353 13.7077L11.9205 15.4155C11.7123 15.5195 11.4827 15.5736 11.25 15.5736C11.0173 15.5736 10.7877 15.5195 10.5795 15.4155L7.4205 13.836C7.2123 13.7319 6.98275 13.6778 6.75 13.6778C6.51726 13.6778 6.2877 13.7319 6.0795 13.836L3.33525 15.2085C3.22077 15.2657 3.09354 15.2926 2.96569 15.2868C2.83784 15.2809 2.71362 15.2424 2.60484 15.175C2.49606 15.1076 2.40635 15.0134 2.34424 14.9015C2.28213 14.7896 2.24969 14.6637 2.25 14.5357V4.96345C2.25008 4.8242 2.28891 4.68773 2.36217 4.56931C2.43542 4.45088 2.54019 4.35519 2.66475 4.29295L6.0795 2.5852C6.2877 2.48116 6.51726 2.427 6.75 2.427C6.98275 2.427 7.2123 2.48116 7.4205 2.5852L10.5795 4.1647Z" stroke="#B9B2A7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M11.25 4.323V15.573" stroke="#B9B2A7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M6.75 2.427V13.677" stroke="#B9B2A7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span>
                    Lahan {lebarLahanAktif} × {panjangLahanAktif} m
                  </span>
                </button>
              </div>

              {/* Zoom control kanan */}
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
                  <svg className="w-3.5 h-3.5 text-[#B8B1A6]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
          )}

          {/* Banner Peringatan Konflik Versi / Notifikasi */}
          {konflikVersi && (
            <div className="p-4 rounded-2xl bg-[#2B1F14] border border-[#6E4926] flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#F3D5B5]">
                Denah telah diperbarui oleh panitia lain. Muat ulang data terbaru sebelum menyimpan.
              </p>
              <button
                type="button"
                onClick={() => router.replace(router.asPath)}
                className="px-3.5 py-1.5 rounded-xl bg-[#E5D5BC] text-[#171715] text-xs font-semibold"
              >
                Muat ulang versi terbaru
              </button>
            </div>
          )}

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

          {/* Kondisi Belum Ada Gambar Denah */}
          {!urlGambar ? (
            <div className="bg-[#191816] rounded-2xl border border-[#2B2927] p-8 max-w-xl mx-auto space-y-5 mt-6">
              <div>
                <h2 className="text-lg font-bold text-[#F7F4EF]">
                  Unggah Gambar Denah Lokasi
                </h2>
                <p className="text-xs text-[#9D968C] mt-1">
                  Unggah file denah berformat PNG atau JPG serta tentukan ukuran lahan sebenarnya dalam meter.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#B8B1A6] mb-1.5">
                    Lebar Lahan (meter)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={lebarMeter}
                    onChange={(e) => setLebarMeter(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#131312] border border-[#2E2C29] text-sm text-[#F3EFEA]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#B8B1A6] mb-1.5">
                    Panjang Lahan (meter)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={panjangMeter}
                    onChange={(e) => setPanjangMeter(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#131312] border border-[#2E2C29] text-sm text-[#F3EFEA]"
                  />
                </div>
              </div>

              <label className="block border-2 border-dashed border-[#34312E] rounded-2xl p-8 text-center cursor-pointer hover:border-[#E5D5BC] transition">
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleUploadDenah}
                  disabled={sedangUpload}
                  className="hidden"
                />
                <p className="text-sm font-semibold text-[#F3EFEA]">
                  {sedangUpload
                    ? 'Mengunggah gambar denah...'
                    : 'Klik untuk memilih gambar denah (PNG / JPG)'}
                </p>
                <p className="text-xs text-[#8C857B] mt-1">
                  Setelah terunggah, kamu dapat langsung menambahkan kotak-kotak booth.
                </p>
              </label>
            </div>
          ) : (
            /* Grid Utama Editor Denah (Kanvas Kiri + Panel Detail Kanan) */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Kanvas Denah Gelap dengan Gambar Denah Terang */}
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

                    {/* Badge nama file di pojok kiri bawah gambar denah */}
                    <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-[#171715]/85 text-[#E6E1D8] text-[11px] font-medium pointer-events-none">
                      {namaFileLatar} · latar
                    </div>

                    {state.present.map((b) => {
                      const terpilih = b.id === state.selectedId;
                      const bertumpuk = validasi.idBertumpuk.has(b.id);
                      const keluarBatas = validasi.idKeluarBatas.has(b.id);
                      const kodeKembar = validasi.idKodeKembar.has(b.id);
                      const bermasalah = bertumpuk || keluarBatas || kodeKembar;

                      const boothDitabrak = bertumpuk
                        ? state.present.find(
                            (lain) =>
                              lain.id !== b.id &&
                              b.x_pct < lain.x_pct + lain.w_pct &&
                              b.x_pct + b.w_pct > lain.x_pct &&
                              b.y_pct < lain.y_pct + lain.h_pct &&
                              b.y_pct + b.h_pct > lain.y_pct
                          )
                        : null;

                      const lebarBoothM = Math.max(
                        1,
                        Math.round((b.w_pct / 100) * lebarLahanAktif)
                      );
                      const panjangBoothM = Math.max(
                        1,
                        Math.round((b.h_pct / 100) * panjangLahanAktif)
                      );

                      let gayaKotak =
                        'bg-[#1B372C] text-[#F3EFEA] border-[#1B372C]';
                      if (bermasalah) {
                        gayaKotak =
                          'bg-[#262320] text-[#F3EFEA] border-[#E05252] ring-2 ring-[#E05252]/40';
                      } else if (b.locked) {
                        gayaKotak =
                          'bg-[#2B2927]/90 text-[#D6D0C7] border-[#4A4640]';
                      } else if (terpilih) {
                        gayaKotak =
                          'bg-[#24211E] text-[#F7F4EF] border-[#E5D5BC] ring-4 ring-[#E5D5BC]/35';
                      }

                      return (
                        <div
                          key={b.id}
                          onClick={(e) => e.stopPropagation()}
                          onPointerDown={(e) => mulaiInteraksiKanvas(e, b, 'drag')}
                          style={{
                            left: `${b.x_pct}%`,
                            top: `${b.y_pct}%`,
                            width: `${b.w_pct}%`,
                            height: `${b.h_pct}%`,
                          }}
                          className={`absolute border-2 rounded-lg flex flex-col items-center justify-center text-center px-1 transition-shadow ${
                            b.locked ? 'cursor-pointer' : 'cursor-move'
                          } ${gayaKotak} ${terpilih ? 'z-30' : 'z-10'}`}
                        >
                          {/* Tooltip merah hanya muncul di atas booth yang aktif/digeser */}
                          {bermasalah && terpilih && (
                            <div className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 rounded-md bg-[#D94A4A] text-white text-[10px] font-semibold shadow-lg z-40 pointer-events-none">
                              ⚠{' '}
                              {bertumpuk
                                ? `Bertumpuk dengan ${boothDitabrak?.code || 'booth lain'}`
                                : keluarBatas
                                  ? 'Keluar batas denah'
                                  : 'Kode booth kembar'}
                            </div>
                          )}

                          <span className="text-xs font-bold leading-tight truncate max-w-full">
                            {b.code || '?'}
                          </span>
                          <span className="text-[10px] text-[#B8C4BE] leading-tight mt-0.5 truncate max-w-full">
                            {b.locked
                              ? 'Terkunci'
                              : `${lebarBoothM}×${panjangBoothM} m`}
                          </span>

                          {/* Handle sudut kotak saat terpilih */}
                          {!b.locked && terpilih && (
                            <>
                              <span className="absolute -top-1 -left-1 w-2 h-2 bg-[#E5D5BC] border border-[#171715]" />
                              <span className="absolute -top-1 -right-1 w-2 h-2 bg-[#E5D5BC] border border-[#171715]" />
                              <span className="absolute -bottom-1 -left-1 w-2 h-2 bg-[#E5D5BC] border border-[#171715]" />
                              <div
                                onClick={(e) => e.stopPropagation()}
                                onPointerDown={(e) =>
                                  mulaiInteraksiKanvas(e, b, 'resize')
                                }
                                className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-[#E5D5BC] border border-[#171715] cursor-nwse-resize"
                              />
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Panel Kanan: Booth Terpilih + Status Validasi */}
              <div className="lg:col-span-4 xl:col-span-3 space-y-4">
                {/* Kartu Booth Terpilih */}
                <div className="bg-[#191816] rounded-2xl border border-[#2B2927] p-5 space-y-4">
                  <p className="text-xs font-medium text-[#9D968C]">
                    Booth terpilih
                  </p>

                  {!boothTerpilih ? (
                    <p className="text-xs text-[#7D766D] leading-relaxed py-4">
                      Klik salah satu kotak booth pada denah untuk melihat atau mengubah kode, ukuran, harga sewa, dan fasilitasnya.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {boothTerpilih.locked && (
                        <div className="p-3 rounded-xl bg-[#292117] border border-[#5C4324] text-[11px] text-[#E6C596] leading-relaxed">
                          Booth ini sudah memiliki pengajuan aktif sehingga posisi, ukuran, dan penghapusannya dikunci.
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-[#EAE5DC] mb-1.5">
                          Kode booth
                        </label>
                        <input
                          type="text"
                          value={boothTerpilih.code}
                          onChange={(e) =>
                            dispatch({
                              type: 'UBAH_ATRIBUT_BOOTH',
                              id: boothTerpilih.id,
                              perubahan: { code: e.target.value },
                            })
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#131312] border border-[#2E2C29] text-sm text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#EAE5DC] mb-1.5">
                            Lebar
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="0.5"
                              min="1"
                              disabled={boothTerpilih.locked}
                              value={Number(
                                ((boothTerpilih.w_pct / 100) * lebarLahanAktif).toFixed(1)
                              )}
                              onChange={(e) => {
                                const meter = Math.max(0.5, Number(e.target.value) || 0.5);
                                const pctBaru = Number(
                                  Math.min(100, (meter / lebarLahanAktif) * 100).toFixed(2)
                                );
                                dispatch({
                                  type: 'UBAH_POSISI_UKURAN',
                                  id: boothTerpilih.id,
                                  w_pct: pctBaru,
                                });
                              }}
                              className="w-full pl-3.5 pr-8 py-2.5 rounded-xl bg-[#131312] border border-[#2E2C29] text-sm text-[#F3EFEA] disabled:opacity-50 focus:outline-none focus:border-[#E5D5BC]"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#8C857B]">
                              m
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#EAE5DC] mb-1.5">
                            Panjang
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="0.5"
                              min="1"
                              disabled={boothTerpilih.locked}
                              value={Number(
                                ((boothTerpilih.h_pct / 100) * panjangLahanAktif).toFixed(1)
                              )}
                              onChange={(e) => {
                                const meter = Math.max(0.5, Number(e.target.value) || 0.5);
                                const pctBaru = Number(
                                  Math.min(100, (meter / panjangLahanAktif) * 100).toFixed(2)
                                );
                                dispatch({
                                  type: 'UBAH_POSISI_UKURAN',
                                  id: boothTerpilih.id,
                                  h_pct: pctBaru,
                                });
                              }}
                              className="w-full pl-3.5 pr-8 py-2.5 rounded-xl bg-[#131312] border border-[#2E2C29] text-sm text-[#F3EFEA] disabled:opacity-50 focus:outline-none focus:border-[#E5D5BC]"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#8C857B]">
                              m
                            </span>
                          </div>
                        </div>
                      </div>

                      <p className="text-[11px] text-[#8C857B] leading-relaxed">
                        Ukuran meter dihitung dari lahan {lebarLahanAktif} × {panjangLahanAktif} m. Posisi disimpan dalam % gambar: X{' '}
                        {Number(boothTerpilih.x_pct).toFixed(1)}%, Y{' '}
                        {Number(boothTerpilih.y_pct).toFixed(1)}%.
                      </p>

                      <div>
                        <label className="block text-xs font-semibold text-[#EAE5DC] mb-1.5">
                          Harga sewa
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-[#9D968C]">
                            Rp
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="10000"
                            value={boothTerpilih.price}
                            onChange={(e) =>
                              dispatch({
                                type: 'UBAH_ATRIBUT_BOOTH',
                                id: boothTerpilih.id,
                                perubahan: { price: Number(e.target.value) || 0 },
                              })
                            }
                            className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-[#131312] border border-[#2E2C29] text-sm text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                          />
                        </div>
                        <p className="text-[11px] text-[#7D766D] mt-1">
                          Tampil ke publik: Rp{formatRupiah(boothTerpilih.price)}
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#EAE5DC] mb-2">
                          Fasilitas
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {(boothTerpilih.facilities || []).map((f, idx) => (
                            <span
                              key={`${f}-${idx}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#242220] border border-[#322F2C] text-xs text-[#E6E1D8]"
                            >
                              {f}
                              <button
                                type="button"
                                onClick={() => hapusFasilitas(idx)}
                                className="text-[#8C857B] hover:text-[#F07171] leading-none"
                              >
                                ×
                              </button>
                            </span>
                          ))}

                          {!sedangTambahFasilitas ? (
                            <button
                              type="button"
                              onClick={() => setSedangTambahFasilitas(true)}
                              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#131312] border border-[#2E2C29] text-xs text-[#9D968C] hover:text-[#F3EFEA] hover:border-[#4A4640] transition"
                            >
                              + Tambah
                            </button>
                          ) : (
                            <div className="w-full flex gap-1.5 mt-1.5">
                              <input
                                type="text"
                                autoFocus
                                placeholder="Listrik 900 W"
                                value={fasilitasBaru}
                                onChange={(e) => setFasilitasBaru(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    tambahFasilitas();
                                  } else if (e.key === 'Escape') {
                                    setSedangTambahFasilitas(false);
                                  }
                                }}
                                className="flex-1 px-3 py-1.5 rounded-xl bg-[#131312] border border-[#2E2C29] text-xs text-[#F3EFEA] focus:outline-none focus:border-[#E5D5BC]"
                              />
                              <button
                                type="button"
                                onClick={tambahFasilitas}
                                className="px-3 py-1.5 rounded-xl bg-[#E5D5BC] text-[#171715] text-xs font-semibold"
                              >
                                OK
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Kartu Peringatan Masalah (muncul saat ada error) */}
                {totalMasalah > 0 && (
                  <div className="rounded-2xl bg-[#271818] border border-[#5C2929] p-4 space-y-1.5">
                    <p className="text-xs font-bold text-[#F28B8B] flex items-center gap-1.5">
                      <span>⚠</span>
                      <span>{totalMasalah} masalah sebelum terbit</span>
                    </p>
                    <p className="text-[11px] text-[#D99B9B] leading-relaxed">
                      {daftarMasalah[0]} Geser atau ubah ukuran, atau tekan Urungkan (Ctrl+Z).
                    </p>
                  </div>
                )}

                {/* Kartu Daftar Periksa Validasi */}
                <div className="rounded-2xl bg-[#191816] border border-[#2B2927] p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className={
                        state.present.length > 0
                          ? 'text-[#6CC492]'
                          : 'text-[#7D766D]'
                      }
                    >
                      {state.present.length > 0 ? '✓' : '○'}
                    </span>
                    <span className="text-[#D6D0C7]">
                      Minimal 1 booth ({state.present.length} booth)
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={
                        validasi.idKodeKembar.size === 0
                          ? 'text-[#6CC492]'
                          : 'text-[#F28B8B]'
                      }
                    >
                      {validasi.idKodeKembar.size === 0 ? '✓' : '×'}
                    </span>
                    <span className="text-[#D6D0C7]">Semua kode unik</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={
                        validasi.idKeluarBatas.size === 0 &&
                        validasi.idBertumpuk.size === 0
                          ? 'text-[#6CC492]'
                          : 'text-[#F28B8B]'
                      }
                    >
                      {validasi.idKeluarBatas.size === 0 &&
                      validasi.idBertumpuk.size === 0
                        ? '✓'
                        : '×'}
                    </span>
                    <span className="text-[#D6D0C7]">
                      Semua booth di dalam gambar
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Ubah Ukuran Lahan */}
        {modalLahan && (
          <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
            <form
              onSubmit={handleSimpanUkuranLahan}
              className="bg-[#191816] border border-[#2B2927] rounded-2xl max-w-sm w-full p-6 space-y-4 text-[#F3EFEA]"
            >
              <h3 className="text-base font-bold">Ukuran Lahan Acara</h3>
              <p className="text-xs text-[#9D968C]">
                Dipakai untuk menghitung konversi ukuran meter setiap booth.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#B8B1A6] mb-1">
                    Lebar (m)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={lebarMeter}
                    onChange={(e) => setLebarMeter(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#131312] border border-[#2E2C29] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#B8B1A6] mb-1">
                    Panjang (m)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={panjangMeter}
                    onChange={(e) => setPanjangMeter(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#131312] border border-[#2E2C29] text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalLahan(false)}
                  className="px-4 py-2 rounded-xl border border-[#2E2C29] text-xs font-medium text-[#B8B1A6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#E5D5BC] text-[#171715] text-xs font-semibold"
                >
                  Terapkan
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Modal Konfirmasi Terbitkan */}
        {modalTerbit && (
          <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
            <div className="bg-[#191816] border border-[#2B2927] rounded-2xl max-w-md w-full p-6 space-y-4 text-[#F3EFEA]">
              <h3 className="text-lg font-bold">Terbitkan Denah & Acara?</h3>
              <p className="text-xs text-[#9D968C] leading-relaxed">
                Setelah diterbitkan, acara ini akan tampil di katalog publik dan
                vendor dapat mulai mengajukan penyewaan booth.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalTerbit(false)}
                  className="px-4 py-2 rounded-xl border border-[#2E2C29] text-xs font-medium text-[#B8B1A6]"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleTerbitkan}
                  disabled={sedangTerbit}
                  className="px-4 py-2 rounded-xl bg-[#E5D5BC] text-[#171715] text-xs font-semibold disabled:opacity-50"
                >
                  {sedangTerbit ? 'Menerbitkan...' : 'Ya, Terbitkan'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </KetuaLayout>
  );
}