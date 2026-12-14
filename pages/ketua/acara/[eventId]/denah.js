import { useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import Script from 'next/script';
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

  const [lebarMeter, setLebarMeter] = useState(acaraAwal.area_width_m || 20);
  const [panjangMeter, setPanjangMeter] = useState(
    acaraAwal.area_length_m || 30
  );
  const [sedangUpload, setSedangUpload] = useState(false);
  const [sedangSimpan, setSedangSimpan] = useState(false);
  const [sedangTerbit, setSedangTerbit] = useState(false);
  const [modalTerbit, setModalTerbit] = useState(false);
  const [konflikVersi, setKonflikVersi] = useState(false);
  const [pesan, setPesan] = useState(null);
  const [fasilitasBaru, setFasilitasBaru] = useState('');

  const validasi = validasiBooths(state.present);
  const boothTerpilih =
    state.present.find((b) => b.id === state.selectedId) || null;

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
          area_width_m: Number(lebarMeter) || 20,
          area_length_m: Number(panjangMeter) || 30,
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
          x_pct: awal.x_pct + dxPct,
          y_pct: awal.y_pct + dyPct,
        };
      } else {
        terakhir = {
          ...awal,
          w_pct: Math.max(3, awal.w_pct + dxPct),
          h_pct: Math.max(3, awal.h_pct + dyPct),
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

  const rasioAspek =
    acara.map_width_px && acara.map_height_px
      ? `${acara.map_width_px} / ${acara.map_height_px}`
      : '16 / 10';

  return (
    <KetuaLayout
      acara={acara}
      acaraSaya={acaraSaya}
      member={member}
      profil={profil}
    >
      <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-[#171715]">Editor Denah</h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-200 text-neutral-800 capitalize">
                {acara.status || 'draft'}
              </span>
            </div>
            <p className="text-sm text-neutral-600 mt-1">
              Atur posisi kotak booth di atas gambar denah lokasi acara.
            </p>
          </div>

          {urlGambar && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => dispatch({ type: 'UNDO' })}
                disabled={state.past.length === 0}
                className="px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm font-medium disabled:opacity-40 hover:bg-neutral-50"
              >
                Undo ({state.past.length})
              </button>
              <button
                type="button"
                onClick={() => dispatch({ type: 'REDO' })}
                disabled={state.future.length === 0}
                className="px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm font-medium disabled:opacity-40 hover:bg-neutral-50"
              >
                Redo ({state.future.length})
              </button>
              <button
                type="button"
                onClick={() => dispatch({ type: 'TAMBAH_BOOTH' })}
                className="px-4 py-2 rounded-xl border border-[#171715] text-[#171715] bg-white text-sm font-semibold hover:bg-neutral-100"
              >
                + Tambah Booth
              </button>
              <button
                type="button"
                onClick={handleSimpanDraf}
                disabled={sedangSimpan || validasi.adaError}
                className="px-4 py-2 rounded-xl bg-[#171715] text-white text-sm font-semibold disabled:opacity-40 hover:bg-neutral-800"
              >
                {sedangSimpan ? 'Menyimpan...' : 'Simpan draf'}
              </button>
              {member?.role === 'ketua' && acara.status !== 'published' && (
                <button
                  type="button"
                  onClick={() => setModalTerbit(true)}
                  disabled={
                    state.dirty ||
                    state.present.length === 0 ||
                    validasi.adaError
                  }
                  className="px-4 py-2 rounded-xl bg-[#E5D5BC] text-[#171715] text-sm font-semibold disabled:opacity-40 hover:opacity-90"
                >
                  Terbitkan
                </button>
              )}
            </div>
          )}
        </div>

        {konflikVersi && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-amber-900">
              Denah telah diperbarui oleh panitia lain. Muat ulang data terbaru
              sebelum menyimpan agar perubahan tidak saling menimpa.
            </p>
            <button
              type="button"
              onClick={() => router.replace(router.asPath)}
              className="px-3.5 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-semibold"
            >
              Muat ulang versi terbaru
            </button>
          </div>
        )}

        {pesan && (
          <div
            className={`p-4 rounded-xl text-sm border ${
              pesan.jenis === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {pesan.teks}
          </div>
        )}

        {validasi.adaError && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
            Terdapat booth yang bertumpuk, keluar batas gambar, atau memiliki kode
            booth yang sama (ditandai merah pada kanvas).
          </div>
        )}

        {!urlGambar ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-8 max-w-xl mx-auto space-y-5">
            <div>
              <h2 className="text-lg font-bold text-[#171715]">
                Unggah Gambar Denah Lokasi
              </h2>
              <p className="text-sm text-neutral-600 mt-1">
                Unggah file denah berformat PNG atau JPG serta tentukan ukuran
                lahan sebenarnya dalam meter.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Lebar Lahan (meter)
                </label>
                <input
                  type="number"
                  min="1"
                  value={lebarMeter}
                  onChange={(e) => setLebarMeter(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Panjang Lahan (meter)
                </label>
                <input
                  type="number"
                  min="1"
                  value={panjangMeter}
                  onChange={(e) => setPanjangMeter(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 text-sm"
                />
              </div>
            </div>

            <label className="block border-2 border-dashed border-neutral-300 rounded-2xl p-8 text-center cursor-pointer hover:border-[#171715] transition">
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleUploadDenah}
                disabled={sedangUpload}
                className="hidden"
              />
              <p className="text-sm font-semibold text-[#171715]">
                {sedangUpload
                  ? 'Mengunggah gambar denah...'
                  : 'Klik untuk memilih gambar denah (PNG / JPG)'}
              </p>
              <p className="text-xs text-neutral-500 mt-1">
                Setelah terunggah, kamu dapat langsung menambahkan kotak-kotak booth.
              </p>
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 bg-white rounded-2xl border border-neutral-200 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs text-neutral-500">
                <span>
                  Lahan: {acara.area_width_m || lebarMeter}m ×{' '}
                  {acara.area_length_m || panjangMeter}m • Total:{' '}
                  {state.present.length} booth
                </span>
                <label className="underline cursor-pointer text-[#171715] font-medium">
                  Ganti gambar denah
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={handleUploadDenah}
                    className="hidden"
                  />
                </label>
              </div>

              <div
                ref={kanvasRef}
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget) {
                    dispatch({ type: 'PILIH_BOOTH', id: null });
                  }
                }}
                style={{ aspectRatio: rasioAspek }}
                className="relative w-full overflow-hidden rounded-xl border border-neutral-300 bg-neutral-100 select-none"
              >
                <img
                  src={urlGambar}
                  alt="Denah Acara"
                  draggable={false}
                  className="w-full h-full object-fill pointer-events-none"
                />

                {state.present.map((b) => {
                  const terpilih = b.id === state.selectedId;
                  const bermasalah =
                    validasi.idBertumpuk.has(b.id) ||
                    validasi.idKeluarBatas.has(b.id) ||
                    validasi.idKodeKembar.has(b.id);

                  let gayaKotak =
                    'bg-[#171715]/80 text-[#E5D5BC] border-[#E5D5BC]';
                  if (bermasalah) {
                    gayaKotak = 'bg-red-600/85 text-white border-red-200';
                  } else if (b.locked) {
                    gayaKotak =
                      'bg-neutral-700/85 text-white/80 border-white/40';
                  } else if (terpilih) {
                    gayaKotak =
                      'bg-[#E5D5BC]/95 text-[#171715] border-[#171715] ring-2 ring-[#171715]';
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
                      className={`absolute border-2 rounded-md flex flex-col items-center justify-center text-center px-1 transition-shadow ${
                        b.locked ? 'cursor-pointer' : 'cursor-move'
                      } ${gayaKotak}`}
                    >
                      <span className="text-xs font-bold leading-tight truncate max-w-full">
                        {b.code || '?'}
                      </span>
                      {b.locked && (
                        <span className="text-[9px] uppercase tracking-wider opacity-80">
                          Terkunci
                        </span>
                      )}

                      {!b.locked && terpilih && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          onPointerDown={(e) =>
                            mulaiInteraksiKanvas(e, b, 'resize')
                          }
                          className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-[#171715] border-2 border-white cursor-nwse-resize"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
              <h2 className="text-base font-bold text-[#171715]">
                Detail Booth
              </h2>

              {!boothTerpilih ? (
                <p className="text-sm text-neutral-500">
                  Klik salah satu kotak booth pada denah untuk mengubah kode,
                  harga sewa, atau fasilitasnya.
                </p>
              ) : (
                <div className="space-y-4">
                  {boothTerpilih.locked && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      Booth ini sudah memiliki pengajuan aktif sehingga posisi
                      dan penghapusannya dikunci.
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Kode Booth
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
                      className="w-full px-3 py-2 rounded-xl border border-neutral-300 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Harga Sewa (Rp)
                    </label>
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
                      className="w-full px-3 py-2 rounded-xl border border-neutral-300 text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">
                        Lebar (%)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="2"
                        max="100"
                        disabled={boothTerpilih.locked}
                        value={boothTerpilih.w_pct}
                        onChange={(e) =>
                          dispatch({
                            type: 'UBAH_POSISI_UKURAN',
                            id: boothTerpilih.id,
                            w_pct: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 text-sm disabled:bg-neutral-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">
                        Tinggi (%)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="2"
                        max="100"
                        disabled={boothTerpilih.locked}
                        value={boothTerpilih.h_pct}
                        onChange={(e) =>
                          dispatch({
                            type: 'UBAH_POSISI_UKURAN',
                            id: boothTerpilih.id,
                            h_pct: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-neutral-300 text-sm disabled:bg-neutral-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Fasilitas Booth
                    </label>
                    <div className="flex gap-2 mb-2">
                      <input
                        type="text"
                        placeholder="Contoh: Listrik 450W"
                        value={fasilitasBaru}
                        onChange={(e) => setFasilitasBaru(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            tambahFasilitas();
                          }
                        }}
                        className="flex-1 px-3 py-1.5 rounded-xl border border-neutral-300 text-sm"
                      />
                      <button
                        type="button"
                        onClick={tambahFasilitas}
                        className="px-3 py-1.5 rounded-xl bg-[#171715] text-white text-xs font-semibold"
                      >
                        Tambah
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(boothTerpilih.facilities || []).map((f, idx) => (
                        <span
                          key={`${f}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-100 text-xs text-neutral-800"
                        >
                          {f}
                          <button
                            type="button"
                            onClick={() => hapusFasilitas(idx)}
                            className="text-neutral-500 hover:text-red-600 font-bold"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>

                  {!boothTerpilih.locked && (
                    <button
                      type="button"
                      onClick={() =>
                        dispatch({ type: 'HAPUS_BOOTH', id: boothTerpilih.id })
                      }
                      className="w-full py-2 rounded-xl border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50"
                    >
                      Hapus Booth Ini
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {modalTerbit && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-[#171715]">
              Terbitkan Denah & Acara?
            </h3>
            <p className="text-sm text-neutral-600">
              Setelah diterbitkan, acara ini akan tampil di katalog publik dan
              vendor dapat mulai mengajukan penyewaan booth.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalTerbit(false)}
                className="px-4 py-2 rounded-xl border border-neutral-300 text-sm font-medium"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleTerbitkan}
                disabled={sedangTerbit}
                className="px-4 py-2 rounded-xl bg-[#171715] text-white text-sm font-semibold disabled:opacity-50"
              >
                {sedangTerbit ? 'Menerbitkan...' : 'Ya, Terbitkan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </KetuaLayout>
  );
}