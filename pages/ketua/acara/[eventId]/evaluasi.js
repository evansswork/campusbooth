import { useMemo, useState } from 'react';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';

function formatAngka(nilai) {
  return new Intl.NumberFormat('id-ID').format(Number(nilai) || 0);
}

function formatSkorDesimal(nilai) {
  if (nilai === null || nilai === undefined || Number.isNaN(Number(nilai))) {
    return '0,0';
  }
  return Number(nilai).toFixed(1).replace('.', ',');
}

function labelStatusAcara(status) {
  const s = String(status || '').toLowerCase();
  if (['completed', 'finished', 'closed'].includes(s)) return 'Selesai';
  if (['published', 'active', 'open'].includes(s)) return 'Terbit';
  if (s === 'cancelled') return 'Dibatalkan';
  return 'Draf';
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

  // Ambil semua booth terkonfirmasi di acara ini
  const { data: daftarPengajuan } = await supabase
    .from('applications')
    .select(
      `
      *,
      booths (
        id,
        code,
        size,
        width,
        height
      )
    `
    )
    .eq('event_id', acara.id)
    .in('status', ['paid', 'confirmed', 'completed'])
    .order('created_at', { ascending: true });

  // Coba ambil data feedback & evaluasi terpisah jika tabelnya tersedia
  const [{ data: daftarFeedback }, { data: daftarEvaluasi }] = await Promise.all([
    supabase.from('event_feedbacks').select('*').eq('event_id', acara.id),
    supabase.from('tenant_evaluations').select('*').eq('event_id', acara.id),
  ]);

  const mapFeedback = new Map(
    (daftarFeedback || []).map((f) => [f.application_id, f])
  );
  const mapEvaluasi = new Map(
    (daftarEvaluasi || []).map((e) => [e.application_id, e])
  );

  const items = (daftarPengajuan || []).map((app) => {
    const fb = mapFeedback.get(app.id) || {};
    const ev = mapEvaluasi.get(app.id) || {};

    const crowdRating =
      fb.crowd_rating ?? app.crowd_rating ?? app.feedback_crowd ?? null;
    const facilityRating =
      fb.facility_rating ??
      app.facility_rating ??
      app.feedback_facility ??
      null;
    const managementRating =
      fb.management_rating ??
      app.management_rating ??
      app.feedback_management ??
      null;
    const suggestion =
      fb.suggestion ?? fb.comment ?? app.feedback_suggestion ?? '';

    const ukuranBooth =
      app.booths?.size ||
      (app.booths?.width && app.booths?.height
        ? `${app.booths.width}×${app.booths.height} m`
        : '3×3 m');

    return {
      application_id: app.id,
      tenant_id: app.tenant_id || app.user_id || null,
      booth_code: app.booths?.code || app.booth_code || '-',
      booth_size: ukuranBooth,
      business_name: app.business_name || app.brand_name || 'Tenant',
      has_feedback:
        crowdRating !== null ||
        facilityRating !== null ||
        Boolean(suggestion),
      crowd_rating: crowdRating !== null ? Number(crowdRating) : null,
      facility_rating: facilityRating !== null ? Number(facilityRating) : null,
      management_rating:
        managementRating !== null ? Number(managementRating) : null,
      suggestion,
      attendance: ev.attendance || app.eval_attendance || 'tepat_waktu',
      cleanliness: ev.cleanliness || app.eval_cleanliness || 'baik',
      compliance: ev.compliance || app.eval_compliance || 'patuh',
      incident_note: ev.incident_note || app.eval_incident_note || '',
      restrict_future: Boolean(ev.restrict_future || app.eval_restrict_future),
      report_superadmin: Boolean(
        ev.report_superadmin || app.eval_report_superadmin
      ),
    };
  });

  return {
    props: {
      acara,
      acaraSaya: acaraSaya || [],
      member,
      profil: profil || { full_name: 'Ketua', email: claims.email || '' },
      itemsAwal: items,
    },
  };
}

export default function SetelahAcaraPage({
  acara: acaraAwal,
  acaraSaya,
  member,
  profil,
  itemsAwal = [],
}) {
  const [acara, setAcara] = useState(acaraAwal);
  const [items, setItems] = useState(itemsAwal);
  const [selectedAppId, setSelectedAppId] = useState(
    itemsAwal[0]?.application_id || null
  );

  // State edit jumlah pengunjung
  const [editPengunjung, setEditPengunjung] = useState(false);
  const [inputPengunjung, setInputPengunjung] = useState(
    String(acaraAwal.visitor_count ?? acaraAwal.total_visitors ?? 0)
  );
  const [simpanPengunjung, setSimpanPengunjung] = useState(false);

  const [sedangSimpanEval, setSedangSimpanEval] = useState(false);
  const [pesan, setPesan] = useState(null);

  const itemTerpilih =
    items.find((i) => i.application_id === selectedAppId) || items[0] || null;

  // Hitung 5 metrik ringkasan dari data live
  const ringkasan = useMemo(() => {
    const totalBooth = items.length;
    const denganFeedback = items.filter((i) => i.has_feedback);

    const avg = (arr) => {
      const valid = arr.filter((v) => v !== null && !Number.isNaN(v));
      if (valid.length === 0) return 0;
      return valid.reduce((a, b) => a + b, 0) / valid.length;
    };

    return {
      responCount: denganFeedback.length,
      totalBooth,
      avgCrowd: avg(items.map((i) => i.crowd_rating)),
      avgFacility: avg(items.map((i) => i.facility_rating)),
      avgManagement: avg(items.map((i) => i.management_rating)),
      visitors: Number(acara.visitor_count ?? acara.total_visitors ?? 0),
    };
  }, [items, acara.visitor_count, acara.total_visitors]);

  function ubahFieldEvaluasi(field, value) {
    if (!itemTerpilih) return;
    setItems((prev) =>
      prev.map((item) =>
        item.application_id === itemTerpilih.application_id
          ? { ...item, [field]: value }
          : item
      )
    );
  }

  async function handleSimpanPengunjung(e) {
    e.preventDefault();
    setSimpanPengunjung(true);
    setPesan(null);

    try {
      const supabase = createClient();
      const jumlahBaru = Math.max(0, parseInt(inputPengunjung, 10) || 0);

      const { data, error } = await supabase
        .from('events')
        .update({ visitor_count: jumlahBaru })
        .eq('id', acara.id)
        .select('*')
        .single();

      if (error) throw error;
      if (data) setAcara(data);
      setEditPengunjung(false);
      setPesan({
        jenis: 'sukses',
        teks: 'Jumlah pengunjung berhasil diperbarui.',
      });
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal menyimpan jumlah pengunjung.',
      });
    } finally {
      setSimpanPengunjung(false);
    }
  }

  async function handleSimpanEvaluasi(e) {
    e.preventDefault();
    if (!itemTerpilih) return;

    setSedangSimpanEval(true);
    setPesan(null);

    const adaInsiden = Boolean(itemTerpilih.incident_note?.trim());

    try {
      const supabase = createClient();

      // Simpan ke tabel tenant_evaluations (upsert per application_id)
      const { error: errUpsert } = await supabase
        .from('tenant_evaluations')
        .upsert(
          {
            event_id: acara.id,
            application_id: itemTerpilih.application_id,
            tenant_id: itemTerpilih.tenant_id,
            attendance: itemTerpilih.attendance,
            cleanliness: itemTerpilih.cleanliness,
            compliance: itemTerpilih.compliance,
            incident_note: itemTerpilih.incident_note.trim(),
            restrict_future: adaInsiden
              ? Boolean(itemTerpilih.restrict_future)
              : false,
            report_superadmin: adaInsiden
              ? Boolean(itemTerpilih.report_superadmin)
              : false,
            evaluated_by: profil.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'application_id' }
        );

      // Fallback simpan langsung ke kolom applications jika tabel tenant_evaluations belum dibuat
      if (errUpsert) {
        const { error: errApp } = await supabase
          .from('applications')
          .update({
            eval_attendance: itemTerpilih.attendance,
            eval_cleanliness: itemTerpilih.cleanliness,
            eval_compliance: itemTerpilih.compliance,
            eval_incident_note: itemTerpilih.incident_note.trim(),
            eval_restrict_future: adaInsiden
              ? Boolean(itemTerpilih.restrict_future)
              : false,
            eval_report_superadmin: adaInsiden
              ? Boolean(itemTerpilih.report_superadmin)
              : false,
          })
          .eq('id', itemTerpilih.application_id);

        if (errApp) throw errApp;
      }

      setPesan({
        jenis: 'sukses',
        teks: `Evaluasi internal untuk ${itemTerpilih.business_name} (${itemTerpilih.booth_code}) berhasil disimpan.`,
      });
    } catch (err) {
      setPesan({
        jenis: 'error',
        teks: err.message || 'Gagal menyimpan evaluasi tenant.',
      });
    } finally {
      setSedangSimpanEval(false);
    }
  }

  function warnaProgressBar(skor) {
    if (skor >= 4) return 'bg-[#94D8B9]';
    if (skor >= 3) return 'bg-[#D694AF]';
    return 'bg-[#D9534F]';
  }

  const adaInsidenTerisi = Boolean(itemTerpilih?.incident_note?.trim());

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
          {/* Header Halaman + Badge Status Acara */}
          <div className="flex flex-wrap items-center gap-3.5">
            <h1 className="text-[32px] font-extrabold tracking-tight text-[#F7F4EF] leading-none">
              Setelah acara
            </h1>
            <span className="px-3 py-1 rounded-full bg-[#22201D] border border-[#322F2A] text-[11px] font-medium text-[#B8B1A6]">
              {acara.name} · {labelStatusAcara(acara.status)}
            </span>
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

          {/* 5 Kartu Ringkasan Metrik */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {/* Kartu 1: Respons feedback */}
            <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-2">
              <p className="text-xs text-[#9D968C]">Respons feedback</p>
              <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                {ringkasan.responCount} / {ringkasan.totalBooth}
              </p>
              <p className="text-[11px] text-[#7D766D]">booth terkonfirmasi</p>
            </div>

            {/* Kartu 2: Keramaian */}
            <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-2">
              <p className="text-xs text-[#9D968C]">Keramaian</p>
              <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                {formatSkorDesimal(ringkasan.avgCrowd)} / 5
              </p>
              <p className="text-[11px] text-[#7D766D]">rata-rata</p>
            </div>

            {/* Kartu 3: Lokasi & fasilitas */}
            <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-2">
              <p className="text-xs text-[#9D968C]">Lokasi &amp; fasilitas</p>
              <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                {formatSkorDesimal(ringkasan.avgFacility)} / 5
              </p>
              <p className="text-[11px] text-[#7D766D]">rata-rata</p>
            </div>

            {/* Kartu 4: Pengelolaan acara */}
            <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-2">
              <p className="text-xs text-[#9D968C]">Pengelolaan acara</p>
              <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                {formatSkorDesimal(ringkasan.avgManagement)} / 5
              </p>
              <p className="text-[11px] text-[#7D766D]">rata-rata</p>
            </div>

            {/* Kartu 5: Pengunjung */}
            <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-2 col-span-2 sm:col-span-1">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#9D968C]">Pengunjung</p>
                {!editPengunjung && (
                  <button
                    type="button"
                    onClick={() => setEditPengunjung(true)}
                    className="text-[10px] text-[#E5D5BC] hover:underline"
                  >
                    Ubah
                  </button>
                )}
              </div>

              {editPengunjung ? (
                <form
                  onSubmit={handleSimpanPengunjung}
                  className="flex items-center gap-1.5 pt-1"
                >
                  <input
                    type="number"
                    min="0"
                    value={inputPengunjung}
                    onChange={(e) => setInputPengunjung(e.target.value)}
                    className="w-full px-2.5 py-1 rounded-lg bg-[#1C1B19] border border-[#38342F] text-sm font-bold text-[#F7F4EF] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={simpanPengunjung}
                    className="px-2.5 py-1 rounded-lg bg-[#E5D5BC] text-[#171614] text-[11px] font-bold"
                  >
                    OK
                  </button>
                </form>
              ) : (
                <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                  {formatAngka(ringkasan.visitors)}
                </p>
              )}
              <p className="text-[11px] text-[#7D766D]">dicatat panitia</p>
            </div>
          </div>

          {/* Grid Utama 2 Kolom (Kiri Tabel Feedback 7 Kolom, Kanan Form Evaluasi 5 Kolom) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* KOLOM KIRI: Feedback per booth */}
            <section className="lg:col-span-7 bg-[#181715] rounded-2xl border border-[#2A2825] overflow-hidden">
              <div className="px-6 pt-6 pb-4">
                <h2 className="text-base font-bold text-[#F5F2EC]">
                  Feedback per booth
                </h2>
              </div>

              {items.length === 0 ? (
                <div className="px-6 pb-10 pt-4 text-center text-xs text-[#7D766D]">
                  Belum ada booth terkonfirmasi pada acara ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#262422] text-[11px] font-medium text-[#8C857B]">
                        <th className="py-3 px-6 w-[25%]">Booth &amp; usaha</th>
                        <th className="py-3 px-4 w-[28%]">Keramaian</th>
                        <th className="py-3 px-4 w-[13%]">Fasilitas</th>
                        <th className="py-3 px-6 w-[34%]">Saran</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#23211F] text-xs">
                      {items.map((item) => {
                        const aktif =
                          itemTerpilih?.application_id === item.application_id;
                        const skorCrowd = item.crowd_rating ?? 0;
                        const persentaseBar = Math.min(
                          100,
                          Math.max(0, (skorCrowd / 5) * 100)
                        );

                        return (
                          <tr
                            key={item.application_id}
                            onClick={() =>
                              setSelectedAppId(item.application_id)
                            }
                            className={`cursor-pointer transition-colors ${
                              aktif
                                ? 'bg-[#252320]'
                                : 'hover:bg-[#1D1C19]'
                            }`}
                          >
                            {/* Kolom Booth & usaha */}
                            <td className="py-4 px-6">
                              <p className="font-bold text-[#F5F2EC]">
                                {item.booth_code}
                              </p>
                              <p className="text-[11px] text-[#9D968C] mt-0.5">
                                {item.business_name}
                              </p>
                            </td>

                            {/* Kolom Keramaian (Progress bar + X/5) */}
                            <td className="py-4 px-4">
                              {item.crowd_rating !== null ? (
                                <div className="flex items-center gap-2.5">
                                  <div className="w-20 h-1.5 rounded-full bg-[#2B2926] overflow-hidden shrink-0">
                                    <div
                                      style={{ width: `${persentaseBar}%` }}
                                      className={`h-full rounded-full ${warnaProgressBar(
                                        skorCrowd
                                      )}`}
                                    />
                                  </div>
                                  <span className="text-[11px] text-[#B8B1A6]">
                                    {skorCrowd}/5
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[11px] text-[#6E6860]">
                                  Belum diisi
                                </span>
                              )}
                            </td>

                            {/* Kolom Fasilitas */}
                            <td className="py-4 px-4 text-[#D6D0C7]">
                              {item.facility_rating !== null
                                ? `${item.facility_rating}/5`
                                : '-'}
                            </td>

                            {/* Kolom Saran */}
                            <td className="py-4 px-6 text-[#D6D0C7] leading-relaxed">
                              {item.suggestion || (
                                <span className="text-[#6E6860]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* KOLOM KANAN: Panel Evaluasi Internal Tenant */}
            <section className="lg:col-span-5 bg-[#181715] rounded-2xl border border-[#2A2825] p-6">
              {!itemTerpilih ? (
                <div className="py-16 text-center text-xs text-[#7D766D]">
                  Pilih salah satu booth di tabel sebelah kiri untuk mengisi
                  evaluasi internal.
                </div>
              ) : (
                <form onSubmit={handleSimpanEvaluasi} className="space-y-5">
                  {/* Header Kotak Booth + Judul Evaluasi */}
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-[#131312] border border-[#2B2926] flex flex-col items-center justify-center shrink-0">
                      <span className="text-xs font-extrabold text-[#F5F2EC]">
                        {itemTerpilih.booth_code}
                      </span>
                      <span className="text-[10px] text-[#7D766D]">
                        {itemTerpilih.booth_size}
                      </span>
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-[#F5F2EC]">
                        Evaluasi {itemTerpilih.business_name}
                      </h2>
                      <p className="text-[11px] text-[#8C857B] mt-0.5">
                        Catatan internal, hanya terlihat panitia
                      </p>
                    </div>
                  </div>

                  {/* Pilihan 1: Kehadiran */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-[#E8E3DA]">
                      Kehadiran
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'tepat_waktu', label: 'Tepat waktu' },
                        { id: 'terlambat', label: 'Terlambat' },
                        { id: 'tidak_hadir', label: 'Tidak hadir' },
                      ].map((opsi) => {
                        const aktif = itemTerpilih.attendance === opsi.id;
                        return (
                          <button
                            key={opsi.id}
                            type="button"
                            onClick={() =>
                              ubahFieldEvaluasi('attendance', opsi.id)
                            }
                            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition border ${
                              aktif
                                ? 'bg-[#E5D5BC] text-[#171614] border-[#E5D5BC]'
                                : 'bg-[#1D1C19] text-[#B8B1A6] border-[#2C2A27] hover:border-[#3E3B36]'
                            }`}
                          >
                            {opsi.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Pilihan 2: Kebersihan */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-[#E8E3DA]">
                      Kebersihan
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'baik', label: 'Baik' },
                        { id: 'cukup', label: 'Cukup' },
                        { id: 'buruk', label: 'Buruk' },
                      ].map((opsi) => {
                        const aktif = itemTerpilih.cleanliness === opsi.id;
                        return (
                          <button
                            key={opsi.id}
                            type="button"
                            onClick={() =>
                              ubahFieldEvaluasi('cleanliness', opsi.id)
                            }
                            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition border ${
                              aktif
                                ? 'bg-[#E5D5BC] text-[#171614] border-[#E5D5BC]'
                                : 'bg-[#1D1C19] text-[#B8B1A6] border-[#2C2A27] hover:border-[#3E3B36]'
                            }`}
                          >
                            {opsi.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Pilihan 3: Kepatuhan aturan */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-[#E8E3DA]">
                      Kepatuhan aturan
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'patuh', label: 'Patuh' },
                        { id: 'teguran', label: 'Teguran' },
                        { id: 'pelanggaran', label: 'Pelanggaran' },
                      ].map((opsi) => {
                        const aktif = itemTerpilih.compliance === opsi.id;
                        return (
                          <button
                            key={opsi.id}
                            type="button"
                            onClick={() =>
                              ubahFieldEvaluasi('compliance', opsi.id)
                            }
                            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition border ${
                              aktif
                                ? 'bg-[#E5D5BC] text-[#171614] border-[#E5D5BC]'
                                : 'bg-[#1D1C19] text-[#B8B1A6] border-[#2C2A27] hover:border-[#3E3B36]'
                            }`}
                          >
                            {opsi.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Textarea Insiden & tindak lanjut */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-[#E8E3DA]">
                      Insiden &amp; tindak lanjut
                    </label>
                    <textarea
                      rows={3}
                      value={itemTerpilih.incident_note}
                      onChange={(e) =>
                        ubahFieldEvaluasi('incident_note', e.target.value)
                      }
                      placeholder="Tidak ada insiden."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#1C1B19] border border-[#2B2926] text-xs text-[#E8E3DA] placeholder-[#6B655D] focus:outline-none focus:border-[#E5D5BC] resize-none transition"
                    />
                    <p className="text-[11px] text-[#7D766D] leading-relaxed">
                      Ada insiden? Isi kolom di atas untuk membuka opsi Batasi
                      pengajuan dan Laporkan ke Superadmin.
                    </p>
                  </div>

                  {/* Opsi Lanjutan (Muncul Otomatis Jika Kolom Insiden Diisi) */}
                  {adaInsidenTerisi && (
                    <div className="p-3.5 rounded-xl bg-[#261818] border border-[#4D2628] space-y-2.5 text-xs text-[#F2B8B8]">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(itemTerpilih.restrict_future)}
                          onChange={(e) =>
                            ubahFieldEvaluasi(
                              'restrict_future',
                              e.target.checked
                            )
                          }
                          className="w-4 h-4 rounded accent-[#E5D5BC]"
                        />
                        <span>Batasi pengajuan tenant pada acara berikutnya</span>
                      </label>

                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(itemTerpilih.report_superadmin)}
                          onChange={(e) =>
                            ubahFieldEvaluasi(
                              'report_superadmin',
                              e.target.checked
                            )
                          }
                          className="w-4 h-4 rounded accent-[#E5D5BC]"
                        />
                        <span>Laporkan pelanggaran ini ke Superadmin</span>
                      </label>
                    </div>
                  )}

                  {/* Tombol Simpan Evaluasi */}
                  <button
                    type="submit"
                    disabled={sedangSimpanEval}
                    className="w-full py-3 px-4 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
                  >
                    {sedangSimpanEval ? 'Menyimpan...' : 'Simpan evaluasi'}
                  </button>
                </form>
              )}
            </section>
          </div>
        </div>
      </div>
    </KetuaLayout>
  );
}