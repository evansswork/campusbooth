import { useMemo, useState } from 'react';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import PopupGalat from '../../../../components/ketua/PopupGalat';
import { buatGalat } from '../../../../components/ketua/pesanGalat';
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

function ekstrakBarisBooth(kode) {
  const match = String(kode || '')
    .trim()
    .toUpperCase()
    .match(/^([A-Z]+)/);
  return match ? match[1] : 'LAINNYA';
}

// Kolom events.visitor_count belum ada di database, jadi kartunya disembunyikan
// dulu. Ubah ke true setelah kolomnya tersedia.
const TAMPILKAN_PENGUNJUNG = false;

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
    console.error('[evaluasi] Gagal memuat profil:', errProfil);
  }
  if (errAcaraSaya) {
    console.error('[evaluasi] Gagal memuat acaraSaya:', errAcaraSaya);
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
      console.error('[evaluasi] Gagal memuat acara:', errAcara);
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

  // Ambil semua booth di acara ini (agar denah lengkap terlihat) & pengajuan terkonfirmasi
  const [
    { data: semuaBooth, error: errBooth },
    { data: daftarPengajuan, error: errPengajuan },
    { data: daftarFeedback, error: errFeedback },
    { data: daftarPembatasan, error: errPembatasan },
    { data: daftarLaporan, error: errLaporan },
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
        *,
        booths (
          id,
          code,
          w_pct,
          h_pct,
          x_pct,
          y_pct
        )
      `
      )
      .eq('event_id', acara.id)
      .in('status', ['confirmed'])
      .order('created_at', { ascending: true }),
    supabase.from('event_feedback').select('*').eq('event_id', acara.id),
    supabase.from('event_restrictions').select('*').eq('event_id', acara.id),
    supabase.from('cross_event_reports').select('*').eq('source_event_id', acara.id),
  ]);

  if (errBooth) console.error('[evaluasi] Gagal memuat booths:', errBooth);
  if (errPengajuan) console.error('[evaluasi] Gagal memuat applications:', errPengajuan);
  if (errFeedback) console.error('[evaluasi] Gagal memuat event_feedback:', errFeedback);
  if (errPembatasan) console.error('[evaluasi] Gagal memuat event_restrictions:', errPembatasan);
  if (errLaporan) console.error('[evaluasi] Gagal memuat cross_event_reports:', errLaporan);

  const apps = daftarPengajuan || [];
  const appIds = apps.map((a) => a.id).filter(Boolean);

  const { data: daftarEvaluasi, error: errEvaluasi } =
    appIds.length > 0
      ? await supabase
          .from('tenant_evaluations')
          .select('*')
          .in('application_id', appIds)
      : { data: [], error: null };

  if (errEvaluasi) {
    console.error('[evaluasi] Gagal memuat tenant_evaluations:', errEvaluasi);
  }

  const tenantIds = Array.from(
    new Set(apps.map((a) => a.tenant_id).filter(Boolean))
  );

  let mapProfil = new Map();
  let mapRiwayatBazar = new Map();

  if (tenantIds.length > 0) {
    const [
      { data: profilTenants, error: errProfilTenants },
      { data: riwayatSemua, error: errRiwayatSemua },
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, phone_wa')
        .in('id', tenantIds),
      supabase
        .from('applications')
        .select('id, tenant_id, status')
        .in('tenant_id', tenantIds)
        .in('status', ['confirmed']),
    ]);

    if (errProfilTenants) {
      console.error('[evaluasi] Gagal memuat profil tenant:', errProfilTenants);
    }
    if (errRiwayatSemua) {
      console.error('[evaluasi] Gagal memuat riwayat tenant:', errRiwayatSemua);
    }

    (profilTenants || []).forEach((pt) => mapProfil.set(pt.id, pt));

    (riwayatSemua || []).forEach((r) => {
      const uid = r.tenant_id;
      if (!uid) return;
      mapRiwayatBazar.set(uid, (mapRiwayatBazar.get(uid) || 0) + 1);
    });
  }

  const mapFeedback = new Map(
    (daftarFeedback || []).map((f) => [f.application_id, f])
  );
  const mapEvaluasi = new Map(
    (daftarEvaluasi || []).map((e) => [e.application_id, e])
  );
  const mapPembatasan = new Map(
    (daftarPembatasan || []).map((r) => [r.tenant_id, r])
  );
  const mapLaporan = new Map(
    (daftarLaporan || []).map((l) => [l.tenant_id, l])
  );

  const lebarLahan = Number(acara.area_width_m) || 40;
  const panjangLahan = Number(acara.area_length_m) || 25;

  const items = apps.map((app) => {
    const fb = mapFeedback.get(app.id) || {};
    const ev = mapEvaluasi.get(app.id) || {};
    const uid = app.tenant_id || null;
    const profilPemilik = (uid && mapProfil.get(uid)) || {};
    const pembatasan = (uid && mapPembatasan.get(uid)) || null;
    const laporan = (uid && mapLaporan.get(uid)) || null;

    const crowdRating =
      fb.crowd_rating ?? app.crowd_rating ?? app.feedback_crowd ?? null;
    const facilityRating =
      fb.location_rating ??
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

    const wM = app.booths?.width
      ? app.booths.width
      : app.booths?.w_pct
      ? Math.max(1, Math.round((app.booths.w_pct / 100) * lebarLahan))
      : 3;
    const hM = app.booths?.height
      ? app.booths.height
      : app.booths?.h_pct
      ? Math.max(1, Math.round((app.booths.h_pct / 100) * panjangLahan))
      : 3;

    const ukuranBooth = app.booths?.size || `${wM}×${hM} m`;

    const sudahDinilai = Boolean(
      ev.id ||
        app.evaluated_at ||
        app.eval_attendance ||
        app.eval_cleanliness ||
        app.eval_compliance
    );

    return {
      application_id: app.id,
      booth_id: app.booth_id || app.booths?.id || null,
      tenant_id: uid,
      booth_code: app.booths?.code || app.booth_code || '-',
      booth_size: ukuranBooth,
      business_name: app.business_name || app.brand_name || 'Tenant',
      owner_name:
        app.owner_name ||
        app.applicant_name ||
        profilPemilik.full_name ||
        'Pemilik Usaha',
      participation_count: (uid && mapRiwayatBazar.get(uid)) || 1,
      is_evaluated: sudahDinilai,
      has_feedback:
        crowdRating !== null ||
        facilityRating !== null ||
        managementRating !== null ||
        Boolean(suggestion),
      crowd_rating: crowdRating !== null ? Number(crowdRating) : null,
      facility_rating: facilityRating !== null ? Number(facilityRating) : null,
      management_rating:
        managementRating !== null ? Number(managementRating) : null,
      suggestion,
      attendance: ev.attendance || 'hadir',
      cleanliness: ev.cleanliness || 'baik',
      compliance: ev.compliance || 'baik',
      incident_note: ev.incident || '',
      restrict_future: Boolean(pembatasan),
      was_restricted: Boolean(pembatasan),
      restrict_reason: pembatasan?.reason || '',
      report_superadmin: Boolean(laporan),
      was_reported: Boolean(laporan),
    };
  });

  // Gabungkan daftar booth dari tabel booths dengan status pengajuan terkonfirmasi
  const mapAppByBoothCode = new Map(
    items.map((item) => [String(item.booth_code).toUpperCase(), item])
  );

  const denahBooths =
    (semuaBooth || []).length > 0
      ? semuaBooth.map((b) => {
          const wM = b.width
            ? b.width
            : b.w_pct
            ? Math.max(1, Math.round((b.w_pct / 100) * lebarLahan))
            : 3;
          const hM = b.height
            ? b.height
            : b.h_pct
            ? Math.max(1, Math.round((b.h_pct / 100) * panjangLahan))
            : 3;
          const appTerkait =
            mapAppByBoothCode.get(String(b.code).toUpperCase()) || null;

          return {
            id: b.id,
            code: b.code,
            size: b.size || `${wM}×${hM} m`,
            application_id: appTerkait?.application_id || null,
          };
        })
      : items.map((item) => ({
          id: item.booth_id || item.application_id,
          code: item.booth_code,
          size: item.booth_size,
          application_id: item.application_id,
        }));

  return {
    props: {
      acara,
      acaraSaya: acaraSaya || [],
      member,
      profil: profil || { full_name: 'Ketua', email: claims.email || '' },
      itemsAwal: items,
      denahBooths,
    },
  };
}

export default function SetelahAcaraPage({
  acara: acaraAwal,
  acaraSaya,
  member,
  profil,
  itemsAwal = [],
  denahBooths = [],
}) {
  const [acara, setAcara] = useState(acaraAwal);
  const [items, setItems] = useState(itemsAwal);
  const [modeTampilan, setModeTampilan] = useState('denah'); // 'denah' | 'daftar'
  const [selectedAppId, setSelectedAppId] = useState(
    itemsAwal[0]?.application_id || null
  );

  // State edit jumlah pengunjung (untuk mode daftar)
  const [editPengunjung, setEditPengunjung] = useState(false);
  const [inputPengunjung, setInputPengunjung] = useState(
    String(acaraAwal.visitor_count ?? acaraAwal.total_visitors ?? 0)
  );
  const [simpanPengunjung, setSimpanPengunjung] = useState(false);

  const [sedangSimpanEval, setSedangSimpanEval] = useState(false);
  const [pesan, setPesan] = useState(null);

  const bolehKelola = member?.role === 'ketua';

  const indexTerpilih = useMemo(() => {
    const idx = items.findIndex((i) => i.application_id === selectedAppId);
    return idx >= 0 ? idx : items.length > 0 ? 0 : -1;
  }, [items, selectedAppId]);

  const itemTerpilih = indexTerpilih >= 0 ? items[indexTerpilih] : null;

  // Hitung metrik ringkasan & progres penilaian
  const ringkasan = useMemo(() => {
    const totalBooth = items.length;
    const dinilaiCount = items.filter((i) => i.is_evaluated).length;
    const denganFeedback = items.filter((i) => i.has_feedback);

    const avg = (arr) => {
      const valid = arr.filter((v) => v !== null && !Number.isNaN(v));
      if (valid.length === 0) return 0;
      return valid.reduce((a, b) => a + b, 0) / valid.length;
    };

    const skorTerpilih = itemTerpilih
      ? avg([
          itemTerpilih.crowd_rating,
          itemTerpilih.facility_rating,
          itemTerpilih.management_rating,
        ])
      : 0;

    return {
      totalBooth,
      dinilaiCount,
      persenDinilai:
        totalBooth > 0 ? Math.round((dinilaiCount / totalBooth) * 100) : 0,
      responCount: denganFeedback.length,
      avgCrowd: avg(items.map((i) => i.crowd_rating)),
      avgFacility: avg(items.map((i) => i.facility_rating)),
      avgManagement: avg(items.map((i) => i.management_rating)),
      visitors: Number(acara.visitor_count ?? acara.total_visitors ?? 0),
      skorTerpilih,
    };
  }, [items, itemTerpilih, acara.visitor_count, acara.total_visitors]);

  // Kelompokkan booth per baris huruf (A, B, C, dst.) untuk tampilan denah
  const barisDenah = useMemo(() => {
    const map = new Map();
    denahBooths.forEach((b) => {
      const huruf = ekstrakBarisBooth(b.code);
      if (!map.has(huruf)) map.set(huruf, []);
      map.get(huruf).push(b);
    });

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([kodeBaris, booths]) => ({
        kodeBaris,
        booths: booths.sort((x, y) =>
          String(x.code).localeCompare(String(y.code), undefined, {
            numeric: true,
          })
        ),
      }));
  }, [denahBooths]);

  const mapItemByAppId = useMemo(
    () => new Map(items.map((i) => [i.application_id, i])),
    [items]
  );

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

  function pilihBoothBerikutnya() {
    if (items.length <= 1) return;
    const nextIdx = (indexTerpilih + 1) % items.length;
    setSelectedAppId(items[nextIdx].application_id);
    setPesan(null);
  }

  async function handleSimpanPengunjung(e) {
    e.preventDefault();
    if (!bolehKelola) return;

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
      setPesan(buatGalat('Jumlah pengunjung gagal disimpan', err));
    } finally {
      setSimpanPengunjung(false);
    }
  }

  async function handleSimpanEvaluasi(e) {
    e.preventDefault();
    if (!itemTerpilih || !bolehKelola) return;

    if (
      itemTerpilih.restrict_future &&
      !String(itemTerpilih.restrict_reason || '').trim()
    ) {
      setPesan(
        buatGalat(
          'Evaluasi belum bisa disimpan',
          'Harap isi alasan pembatasan pengajuan tenant sebelum menyimpan.'
        )
      );
      return;
    }

    const alasanLaporan = String(
      itemTerpilih.incident_note || itemTerpilih.restrict_reason || ''
    ).trim();

    if (
      itemTerpilih.report_superadmin &&
      !itemTerpilih.was_reported &&
      alasanLaporan.length < 10
    ) {
      setPesan(
        buatGalat(
          'Laporan belum bisa dikirim',
          'Untuk melaporkan ke Superadmin, isi catatan insiden atau alasan pembatasan minimal 10 karakter.'
        )
      );
      return;
    }

    setSedangSimpanEval(true);
    setPesan(null);

    const payloadEval = {
      attendance: itemTerpilih.attendance,
      cleanliness: itemTerpilih.cleanliness,
      compliance: itemTerpilih.compliance,
      incident_note: String(itemTerpilih.incident_note || '').trim(),
      restrict_future: Boolean(itemTerpilih.restrict_future),
      restrict_reason: itemTerpilih.restrict_future
        ? String(itemTerpilih.restrict_reason || '').trim()
        : '',
      report_superadmin: Boolean(itemTerpilih.report_superadmin),
    };

    // Evaluasi, pembatasan, dan laporan disimpan berurutan. Judul galat mengikuti
    // langkah yang gagal supaya Ketua tahu bagian mana yang sudah tersimpan.
    let judulGagal = 'Evaluasi gagal disimpan';

    try {
      const supabase = createClient();

      const { error: errEval } = await supabase.rpc('save_evaluation', {
        p_application_id: itemTerpilih.application_id,
        p_attendance: payloadEval.attendance,
        p_cleanliness: payloadEval.cleanliness,
        p_compliance: payloadEval.compliance,
        p_incident: payloadEval.incident_note || null,
        p_follow_up: null,
      });

      if (errEval) throw errEval;

      if (payloadEval.restrict_future && itemTerpilih.tenant_id) {
        judulGagal = 'Evaluasi tersimpan, tetapi tenant gagal dibatasi';
        const { error: errRestrict } = await supabase.rpc('restrict_tenant', {
          p_event_id: acara.id,
          p_tenant_id: itemTerpilih.tenant_id,
          p_reason: payloadEval.restrict_reason,
        });
        if (errRestrict) throw errRestrict;
      } else if (
        !payloadEval.restrict_future &&
        itemTerpilih.was_restricted &&
        itemTerpilih.tenant_id
      ) {
        judulGagal = 'Evaluasi tersimpan, tetapi pembatasan gagal dicabut';
        const { error: errUnrestrict } = await supabase.rpc('unrestrict_tenant', {
          p_event_id: acara.id,
          p_tenant_id: itemTerpilih.tenant_id,
        });
        if (errUnrestrict) throw errUnrestrict;
      }

      if (
        payloadEval.report_superadmin &&
        !itemTerpilih.was_reported &&
        itemTerpilih.tenant_id
      ) {
        judulGagal = 'Evaluasi tersimpan, tetapi laporan gagal dikirim';
        const { error: errReport } = await supabase.rpc('report_tenant', {
          p_event_id: acara.id,
          p_tenant_id: itemTerpilih.tenant_id,
          p_reason: alasanLaporan,
        });
        if (errReport) throw errReport;
      }

      setItems((prev) =>
        prev.map((item) =>
          item.application_id === itemTerpilih.application_id
            ? {
                ...item,
                ...payloadEval,
                is_evaluated: true,
                was_restricted: payloadEval.restrict_future,
                was_reported:
                  item.was_reported || payloadEval.report_superadmin,
              }
            : item
        )
      );

      setPesan({
        jenis: 'sukses',
        teks: `Evaluasi untuk ${itemTerpilih.business_name} (${itemTerpilih.booth_code}) berhasil disimpan.`,
      });
    } catch (err) {
      setPesan(buatGalat(judulGagal, err));
    } finally {
      setSedangSimpanEval(false);
    }
  }

  function warnaProgressBar(skor) {
    if (skor >= 4) return 'bg-[#94D8B9]';
    if (skor >= 3) return 'bg-[#D694AF]';
    return 'bg-[#D9534F]';
  }

  const labelPemisahBaris = ['Lorong utama · 3 m', 'Jalur servis', 'Area makan'];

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
          {/* Header Halaman + Toggle Tampilan + Progress Pill */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-3 text-[11px] font-semibold tracking-[0.12em] uppercase text-[#9D968C]">
                <span>
                  {member?.role === 'ketua' ? 'KETUA ACARA' : 'PANITIA ACARA'} ·{' '}
                  {acara.name}
                </span>
                <span className="w-8 h-px bg-[#3A3733]" />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-[32px] font-extrabold tracking-tight text-[#F7F4EF] leading-none">
                  Evaluasi tenant
                </h1>
                <span className="px-3 py-1 rounded-full bg-[#22201D] border border-[#322F2A] text-[11px] font-medium text-[#B8B1A6]">
                  {labelStatusAcara(acara.status)}
                </span>
              </div>

              <p className="text-xs text-[#8E877D] pt-1">
                {modeTampilan === 'denah'
                  ? `${acara.name} selesai. Klik booth di denah untuk menilai tenantnya.`
                  : `Ringkasan feedback dan penilaian performa tenant ${acara.name}.`}
              </p>
            </div>

            {/* Kanan Header: Switcher Denah/Daftar + Pill Progres Penilaian */}
            <div className="flex flex-wrap items-center gap-3">
              {/* Toggle Switcher Denah / Daftar */}
              <div className="inline-flex items-center p-1 rounded-xl bg-[#1A1917] border border-[#2C2A26]">
                <button
                  type="button"
                  onClick={() => setModeTampilan('denah')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    modeTampilan === 'denah'
                      ? 'bg-[#E5D5BC] text-[#171614]'
                      : 'text-[#9D968C] hover:text-[#F3EFEA]'
                  }`}
                >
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
                  <span>Denah</span>
                </button>

                <button
                  type="button"
                  onClick={() => setModeTampilan('daftar')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    modeTampilan === 'daftar'
                      ? 'bg-[#E5D5BC] text-[#171614]'
                      : 'text-[#9D968C] hover:text-[#F3EFEA]'
                  }`}
                >
                  <svg
                    className="w-3.5 h-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <line x1="8" y1="6" x2="21" y2="6" />
                    <line x1="8" y1="12" x2="21" y2="12" />
                    <line x1="8" y1="18" x2="21" y2="18" />
                    <line x1="3" y1="6" x2="3.01" y2="6" />
                    <line x1="3" y1="12" x2="3.01" y2="12" />
                    <line x1="3" y1="18" x2="3.01" y2="18" />
                  </svg>
                  <span>Daftar</span>
                </button>
              </div>

              {/* Pill Progres Penilaian */}
              <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-[#191816] border border-[#2B2926]">
                <span className="text-xs font-semibold text-[#D6D0C7]">
                  {ringkasan.dinilaiCount} dari {ringkasan.totalBooth} tenant
                  dinilai
                </span>
                <div className="w-24 h-1.5 rounded-full bg-[#2B2926] overflow-hidden">
                  <div
                    style={{ width: `${ringkasan.persenDinilai}%` }}
                    className="h-full rounded-full bg-[#E5D5BC] transition-all duration-300"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Notifikasi Feedback */}
          {pesan?.jenis === 'sukses' && (
            <div
              role="status"
              className="p-3.5 rounded-2xl text-xs border bg-[#16261E] border-[#264D39] text-[#A8E6C3]"
            >
              {pesan.teks}
            </div>
          )}

          {/* Kartu Ringkasan Metrik (Muncul saat Mode Daftar) */}
          {modeTampilan === 'daftar' && (
            <div className={`grid grid-cols-2 gap-4 ${
                TAMPILKAN_PENGUNJUNG
                  ? 'sm:grid-cols-3 lg:grid-cols-5'
                  : 'lg:grid-cols-4'
              }`}>
              <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-2">
                <p className="text-xs text-[#9D968C]">Respons feedback</p>
                <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                  {ringkasan.responCount} / {ringkasan.totalBooth}
                </p>
                <p className="text-[11px] text-[#7D766D]">booth terkonfirmasi</p>
              </div>

              <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-2">
                <p className="text-xs text-[#9D968C]">Keramaian</p>
                <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                  {formatSkorDesimal(ringkasan.avgCrowd)} / 5
                </p>
                <p className="text-[11px] text-[#7D766D]">rata-rata</p>
              </div>

              <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-2">
                <p className="text-xs text-[#9D968C]">Lokasi &amp; fasilitas</p>
                <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                  {formatSkorDesimal(ringkasan.avgFacility)} / 5
                </p>
                <p className="text-[11px] text-[#7D766D]">rata-rata</p>
              </div>

              <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-2">
                <p className="text-xs text-[#9D968C]">Pengelolaan acara</p>
                <p className="text-3xl font-extrabold tracking-tight text-[#F7F4EF]">
                  {formatSkorDesimal(ringkasan.avgManagement)} / 5
                </p>
                <p className="text-[11px] text-[#7D766D]">rata-rata</p>
              </div>

              {TAMPILKAN_PENGUNJUNG && (
                <div className="bg-[#181715] rounded-2xl border border-[#2A2825] p-5 space-y-2 col-span-2 sm:col-span-1">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-[#9D968C]">Pengunjung</p>
                    {!editPengunjung && bolehKelola && (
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
              )}
            </div>
          )}

          {/* Grid Utama 2 Kolom (Kiri 7 Kolom: Denah / Tabel, Kanan 5 Kolom: Form Evaluasi Ketua) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* ============================================================= */}
            {/* KOLOM KIRI: TAMPILAN DENAH ATAU TAMPILAN DAFTAR               */}
            {/* ============================================================= */}
            {modeTampilan === 'denah' ? (
              <section className="lg:col-span-7 bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-6">
                {barisDenah.length === 0 ? (
                  <div className="py-20 text-center text-xs text-[#7D766D]">
                    Belum ada data booth pada denah acara ini.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Lampu Dekorasi + Panggung */}
                    <div className="flex flex-col items-center gap-2.5">
                      <div className="flex items-center justify-center gap-2.5 flex-wrap px-4">
                        {Array.from({ length: 24 }).map((_, idx) => (
                          <span
                            key={idx}
                            className={`w-1 h-1 rounded-full ${
                              idx % 2 === 0
                                ? 'bg-[#E5D5BC]/80'
                                : 'bg-[#6E6860]/60'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="w-full max-w-md py-2.5 px-6 rounded-xl bg-[#E5D5BC] text-[#171614] text-[11px] font-extrabold tracking-[0.14em] uppercase text-center">
                        PANGGUNG
                      </div>
                    </div>

                    {/* Grid Blok Booth per Baris */}
                    <div className="space-y-3 pt-1">
                      {barisDenah.map((baris, barisIdx) => (
                        <div key={baris.kodeBaris} className="space-y-3">
                          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                            {baris.booths.map((booth) => {
                              const app = booth.application_id
                                ? mapItemByAppId.get(booth.application_id)
                                : null;
                              const isTerisi = Boolean(app);
                              const isSedangDibuka =
                                isTerisi &&
                                itemTerpilih?.application_id ===
                                  app.application_id;
                              const isSudahDinilai = Boolean(app?.is_evaluated);

                              return (
                                <button
                                  key={booth.id}
                                  type="button"
                                  disabled={!isTerisi}
                                  onClick={() => {
                                    if (app) {
                                      setSelectedAppId(app.application_id);
                                      setPesan(null);
                                    }
                                  }}
                                  title={
                                    app
                                      ? `${booth.code} · ${app.business_name}`
                                      : `${booth.code} (Kosong)`
                                  }
                                  className={`relative py-2.5 px-1.5 rounded-xl border flex flex-col items-center justify-center transition ${
                                    isSedangDibuka
                                      ? 'bg-[#26221C] border-[#E5D5BC] ring-1 ring-[#E5D5BC]/50'
                                      : isSudahDinilai
                                      ? 'bg-[#17241E] border-[#2C5240] hover:border-[#4B8A6C]'
                                      : isTerisi
                                      ? 'bg-[#1F1E1B] border-[#33302B] hover:border-[#6B645A]'
                                      : 'bg-[#141312] border-[#22201D] opacity-40 cursor-not-allowed'
                                  }`}
                                >
                                  {isSudahDinilai && !isSedangDibuka && (
                                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#73C99E]" />
                                  )}
                                  <span
                                    className={`text-xs font-extrabold leading-none ${
                                      isSedangDibuka
                                        ? 'text-[#F7F4EF]'
                                        : isSudahDinilai
                                        ? 'text-[#A8E6C3]'
                                        : 'text-[#D6D0C7]'
                                    }`}
                                  >
                                    {booth.code}
                                  </span>
                                  <span className="text-[10px] text-[#7D766D] mt-1 leading-none">
                                    {booth.size}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Lorong / Area Pemisah Antar Baris */}
                          <div className="w-full py-1.5 px-4 rounded-lg bg-[#1F1E1B] border border-[#292724] text-[10px] text-[#8C857B] text-center">
                            {labelPemisahBaris[barisIdx] ||
                              `Lorong ${baris.kodeBaris}`}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Pintu Masuk */}
                    <div className="flex justify-center pt-1">
                      <div className="px-8 py-2 rounded-xl border border-[#8C857B]/70 text-[10px] font-bold tracking-[0.14em] uppercase text-[#B8B1A6]">
                        PINTU MASUK
                      </div>
                    </div>
                  </div>
                )}

                {/* Legenda Status Denah */}
                <div className="flex flex-wrap items-center gap-5 pt-2 text-[11px] text-[#9D968C]">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#4A4640]" />
                    <span>Belum dinilai</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#E5D5BC]" />
                    <span>Sedang dibuka</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#73C99E]" />
                    <span>Sudah dinilai</span>
                  </div>
                </div>
              </section>
            ) : (
              /* TAMPILAN DAFTAR (TABEL FEEDBACK PER BOOTH) */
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
                          <th className="py-3 px-6 w-[26%]">
                            Booth &amp; usaha
                          </th>
                          <th className="py-3 px-4 w-[27%]">Keramaian</th>
                          <th className="py-3 px-4 w-[13%]">Fasilitas</th>
                          <th className="py-3 px-6 w-[34%]">Saran</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#23211F] text-xs">
                        {items.map((item) => {
                          const aktif =
                            itemTerpilih?.application_id ===
                            item.application_id;
                          const skorCrowd = item.crowd_rating ?? 0;
                          const persentaseBar = Math.min(
                            100,
                            Math.max(0, (skorCrowd / 5) * 100)
                          );

                          return (
                            <tr
                              key={item.application_id}
                              onClick={() => {
                                setSelectedAppId(item.application_id);
                                setPesan(null);
                              }}
                              className={`cursor-pointer transition-colors ${
                                aktif ? 'bg-[#252320]' : 'hover:bg-[#1D1C19]'
                              }`}
                            >
                              <td className="py-4 px-6">
                                <div className="flex items-center gap-2">
                                  <p className="font-bold text-[#F5F2EC]">
                                    {item.booth_code}
                                  </p>
                                  {item.is_evaluated && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#73C99E]" />
                                  )}
                                </div>
                                <p className="text-[11px] text-[#9D968C] mt-0.5">
                                  {item.business_name}
                                </p>
                              </td>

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

                              <td className="py-4 px-4 text-[#D6D0C7]">
                                {item.facility_rating !== null
                                  ? `${item.facility_rating}/5`
                                  : '-'}
                              </td>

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
            )}

            {/* ============================================================= */}
            {/* KOLOM KANAN: PANEL EVALUASI KETUA                             */}
            {/* ============================================================= */}
            <section className="lg:col-span-5 bg-[#181715] rounded-2xl border border-[#8E8577]/45 p-6">
              {!itemTerpilih ? (
                <div className="py-16 text-center text-xs text-[#7D766D]">
                  Pilih salah satu booth untuk mengisi evaluasi internal tenant.
                </div>
              ) : (
                <form onSubmit={handleSimpanEvaluasi} className="space-y-5">
                  {/* Header Tenant + Badge Terkonfirmasi */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold text-[#F7F4EF] tracking-tight">
                        {itemTerpilih.booth_code} ·{' '}
                        {itemTerpilih.business_name}
                      </h2>
                      <p className="text-xs text-[#9D968C] mt-0.5">
                        {itemTerpilih.owner_name} ·{' '}
                        {itemTerpilih.participation_count} kali ikut bazar
                      </p>
                    </div>

                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#192D24] border border-[#294D3D] text-[#8CE0B5] text-[11px] font-semibold shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#52C48A]" />
                      Terkonfirmasi
                    </span>
                  </div>

                  <p className="text-xs font-bold text-[#EAE5DC]">
                    Evaluasi Ketua
                  </p>

                  {/* 1. Kehadiran */}
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#D6D0C7]">
                      Kehadiran
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'hadir', label: 'Tepat waktu' },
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

                  {/* 2. Kebersihan */}
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#D6D0C7]">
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

                  {/* 3. Kepatuhan aturan */}
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#D6D0C7]">
                      Kepatuhan aturan
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'baik', label: 'Patuh' },
                        { id: 'cukup', label: 'Teguran' },
                        { id: 'kurang', label: 'Pelanggaran' },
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

                  {/* Kotak Catatan Insiden & Tindak Lanjut */}
                  <div>
                    <textarea
                      rows={3}
                      value={itemTerpilih.incident_note}
                      onChange={(e) =>
                        ubahFieldEvaluasi('incident_note', e.target.value)
                      }
                      placeholder="Insiden & tindak lanjut (kosongkan jika tidak ada insiden)..."
                      className="w-full px-3.5 py-3 rounded-xl bg-[#1C1B19] border border-[#2B2926] text-xs text-[#E8E3DA] placeholder-[#6B655D] leading-relaxed focus:outline-none focus:border-[#E5D5BC] resize-none transition"
                    />
                  </div>

                  {/* Cuplikan Feedback Tenant */}
                  <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#131312] border border-[#262422] text-xs text-[#B8B1A6] leading-relaxed">
                    <svg
                      className="w-4 h-4 shrink-0 mt-0.5 text-[#8C857B]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"
                      />
                    </svg>
                    <div>
                      {itemTerpilih.has_feedback ? (
                        <span>
                          Feedback tenant:{' '}
                          {itemTerpilih.suggestion
                            ? `“${itemTerpilih.suggestion}” `
                            : ''}
                          {ringkasan.skorTerpilih > 0 && (
                            <span className="font-semibold text-[#E8E3DA]">
                              {Math.round(ringkasan.skorTerpilih)}/5
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-[#7D766D]">
                          Tenant belum mengirimkan feedback untuk acara ini.
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Kartu Merah 1: Batasi pengajuan di acara saya */}
                  <div className="p-4 rounded-2xl bg-[#271818] border border-[#4D2627] space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#F4A6A6]">
                      <span>⚠</span>
                      <span>Batasi pengajuan di acara saya</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          ubahFieldEvaluasi('restrict_future', false)
                        }
                        className={`px-3.5 py-1 rounded-full text-xs font-semibold transition ${
                          !itemTerpilih.restrict_future
                            ? 'bg-[#E5D5BC] text-[#171614]'
                            : 'bg-[#1A1313] border border-[#4D2627] text-[#D4A3A3]'
                        }`}
                      >
                        Tidak
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          ubahFieldEvaluasi('restrict_future', true)
                        }
                        className={`px-3.5 py-1 rounded-full text-xs font-semibold transition ${
                          itemTerpilih.restrict_future
                            ? 'bg-[#E5D5BC] text-[#171614]'
                            : 'bg-[#1A1313] border border-[#4D2627] text-[#D4A3A3]'
                        }`}
                      >
                        Batasi
                      </button>
                    </div>

                    {itemTerpilih.restrict_future && (
                      <input
                        type="text"
                        required
                        value={itemTerpilih.restrict_reason}
                        onChange={(e) =>
                          ubahFieldEvaluasi('restrict_reason', e.target.value)
                        }
                        placeholder="Tulis alasan pembatasan pengajuan (wajib)..."
                        className="w-full px-3 py-2 rounded-xl bg-[#181111] border border-[#6E3536] text-xs text-[#F3EFEA] placeholder-[#9E7070] focus:outline-none focus:border-[#E5D5BC]"
                      />
                    )}

                    <p className="text-[11px] text-[#D49A9A] leading-relaxed">
                      Pilih Batasi untuk menutup pengajuan tenant ini di acara
                      yang Anda kelola. Kolom alasan (wajib) muncul setelah
                      dipilih.
                    </p>
                  </div>

                  {/* Kartu Merah 2: Laporkan ke Superadmin */}
                  <div className="p-4 rounded-2xl bg-[#271818] border border-[#4D2627] space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#F4A6A6]">
                      <span>⚠</span>
                      <span>Laporkan ke Superadmin</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          ubahFieldEvaluasi('report_superadmin', false)
                        }
                        className={`px-3.5 py-1 rounded-full text-xs font-semibold transition ${
                          !itemTerpilih.report_superadmin
                            ? 'bg-[#E5D5BC] text-[#171614]'
                            : 'bg-[#1A1313] border border-[#4D2627] text-[#D4A3A3]'
                        }`}
                      >
                        Tidak perlu
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          ubahFieldEvaluasi('report_superadmin', true)
                        }
                        className={`px-3.5 py-1 rounded-full text-xs font-semibold transition ${
                          itemTerpilih.report_superadmin
                            ? 'bg-[#E5D5BC] text-[#171614]'
                            : 'bg-[#1A1313] border border-[#4D2627] text-[#D4A3A3]'
                        }`}
                      >
                        Laporkan insiden
                      </button>
                    </div>

                    <p className="text-[11px] text-[#D49A9A] leading-relaxed">
                      Insiden dan tindak lanjut ikut terkirim. Setelah
                      Superadmin meninjau laporan lintas acara, pengajuan
                      tenant ini di acara lain ditandai Perlu Ditinjau.
                    </p>
                  </div>

                  {/* Tombol Simpan Evaluasi & Booth Berikutnya */}
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={sedangSimpanEval || !bolehKelola}
                      className="py-3 px-4 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
                    >
                      {sedangSimpanEval ? 'Menyimpan...' : 'Simpan evaluasi'}
                    </button>

                    <button
                      type="button"
                      onClick={pilihBoothBerikutnya}
                      disabled={items.length <= 1}
                      className="py-3 px-4 rounded-xl bg-[#24221F] border border-[#34312D] text-xs font-bold text-[#E8E3DA] hover:bg-[#2E2B27] disabled:opacity-40 transition"
                    >
                      Booth berikutnya
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        </div>
      </div>
      <PopupGalat pesan={pesan} onTutup={() => setPesan(null)} />
    </KetuaLayout>
  );
}