import { useState } from 'react';
import Link from 'next/link';
import SuperadminLayout from '@/components/superadmin/SuperadminLayout';
import DialogKonfirmasi from '@/components/ketua/DialogKonfirmasi';
import PopupGalat from '@/components/ketua/PopupGalat';
import { buatGalat } from '@/components/ketua/pesanGalat';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';

const PAGE_LIMIT = 20;

export async function getServerSideProps(context) {
  const auth = await requireUser(context);
  if (auth.redirect) return auth;

  const { supabase, claims } = auth;
  if (claims?.app_metadata?.role !== 'superadmin') {
    return { redirect: { destination: '/', permanent: false } };
  }

  const [
    { data: profil, error: errProfil },
    { data: accounts, error: errAccounts },
    { data: reports, error: errReports },
    { data: events, error: errEvents },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name')
      .eq('id', claims.sub)
      .single(),
    supabase.rpc('admin_list_accounts', {
      p_search: '',
      p_limit: PAGE_LIMIT,
      p_offset: 0,
    }),
    supabase
      .from('cross_event_reports')
      .select('*')
      .eq('status', 'menunggu')
      .order('created_at', { ascending: false }),
    supabase.from('events').select('id, name'),
  ]);

  if (errProfil) console.error('[superadmin/akun] Gagal memuat profil:', errProfil);
  if (errAccounts) console.error('[superadmin/akun] Gagal memuat admin_list_accounts:', errAccounts);
  if (errReports) console.error('[superadmin/akun] Gagal memuat laporan:', errReports);
  if (errEvents) console.error('[superadmin/akun] Gagal memuat events:', errEvents);

  const accountsById = {};
  (accounts || []).forEach((a) => {
    accountsById[a.user_id] = a;
  });

  // Pelapor dan tenant belum tentu ada di 20 akun pertama, jadi namanya diambil
  // langsung dari profiles.
  const userIds = Array.from(
    new Set(
      (reports || []).flatMap((r) => [r.tenant_id, r.reported_by]).filter(Boolean)
    )
  );
  const profilesById = {};
  if (userIds.length > 0) {
    const { data: profileList, error: errProfiles } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', userIds);
    if (errProfiles) {
      console.error('[superadmin/akun] Gagal memuat profiles:', errProfiles);
    }
    (profileList || []).forEach((p) => {
      profilesById[p.id] = p;
    });
  }

  const eventsById = {};
  (events || []).forEach((ev) => {
    eventsById[ev.id] = ev;
  });

  const pendingReports = (reports || []).map((r) => ({
    ...r,
    tenant_name: profilesById[r.tenant_id]?.full_name || 'Tenant',
    tenant_email: accountsById[r.tenant_id]?.email || '',
    reporter_name: profilesById[r.reported_by]?.full_name || 'Ketua Acara',
    event_name: eventsById[r.source_event_id]?.name || 'Acara',
  }));

  return {
    props: {
      profil: {
        id: claims.sub,
        full_name: profil?.full_name || 'Admin Kampus',
        email: claims.email || '',
      },
      initialAccounts: accounts || [],
      initialPendingReports: pendingReports,
    },
  };
}

export default function SuperadminAkunPage({
  profil,
  initialAccounts,
  initialPendingReports,
}) {
  const supabase = createClient();
  const [accounts, setAccounts] = useState(initialAccounts);
  const [emailInput, setEmailInput] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [submittingChair, setSubmittingChair] = useState(false);
  const [actionEmail, setActionEmail] = useState(null);
  const [targetAkses, setTargetAkses] = useState(null);
  const [pesan, setPesan] = useState(null);

  const [pendingReports, setPendingReports] = useState(initialPendingReports);
  const [reviewingId, setReviewingId] = useState(null);

  const fetchAccounts = async (nextSearch, nextOffset) => {
    setLoading(true);
    setPesan(null);
    const { data, error } = await supabase.rpc('admin_list_accounts', {
      p_search: nextSearch.trim(),
      p_limit: PAGE_LIMIT,
      p_offset: nextOffset,
    });
    setLoading(false);

    if (error) {
      setPesan(buatGalat('Daftar akun gagal dimuat', error));
      return;
    }
    setAccounts(data || []);
    setOffset(nextOffset);
  };

  const handleTunjukKetua = async (e) => {
    e.preventDefault();
    const email = emailInput.trim();
    if (!email) return;

    setSubmittingChair(true);
    setPesan(null);
    const { error } = await supabase.rpc('grant_chair', {
      p_email: email,
      p_grant: true,
    });
    setSubmittingChair(false);

    if (error) {
      setPesan(buatGalat('Akses Ketua gagal diberikan', error));
      return;
    }

    setEmailInput('');
    // Muat ulang lebih dulu: fetchAccounts mengosongkan pesan saat dimulai
    fetchAccounts(search, offset);
    setPesan({
      jenis: 'sukses',
      teks: `Akses Ketua Acara berhasil diberikan ke ${email}.`,
    });
  };

  const handleToggleChair = async () => {
    if (!targetAkses || actionEmail) return;
    const akun = targetAkses;
    const grant = !akun.can_chair;

    setActionEmail(akun.email);
    setPesan(null);
    const { error } = await supabase.rpc('grant_chair', {
      p_email: akun.email,
      p_grant: grant,
    });
    setActionEmail(null);

    if (error) {
      setPesan(
        buatGalat(
          grant ? 'Akses Ketua gagal diberikan' : 'Akses Ketua gagal dicabut',
          error
        )
      );
      return;
    }
    setTargetAkses(null);

    setAccounts((prev) =>
      prev.map((row) =>
        row.user_id === akun.user_id ? { ...row, can_chair: grant } : row
      )
    );
    setPesan({
      jenis: 'sukses',
      teks: grant
        ? `Akses Ketua diberikan ke ${akun.email}.`
        : `Akses Ketua dicabut dari ${akun.email}.`,
    });
  };

  const handleReviewLaporan = async (reportId, status) => {
    setReviewingId(reportId);
    setPesan(null);
    const { error } = await supabase.rpc('review_report', {
      p_report_id: reportId,
      p_status: status,
      p_note: null,
    });
    setReviewingId(null);

    if (error) {
      setPesan(buatGalat('Laporan gagal ditinjau', error));
      return;
    }

    setPendingReports((prev) => prev.filter((r) => r.id !== reportId));
    setPesan({
      jenis: 'sukses',
      teks:
        status === 'terverifikasi'
          ? 'Laporan diverifikasi. Penanda Perlu Ditinjau aktif untuk tenant ini.'
          : 'Laporan ditolak.',
    });
  };

  const laporanUtama = pendingReports[0] || null;

  return (
    <SuperadminLayout profil={profil} activeMenu="ketua">
      {/* Header */}
      <div className="mb-7">
        <div className="flex items-center gap-3 mb-2">
          <span className="text-[11px] font-semibold tracking-[0.18em] text-[#A8A297] uppercase">
            Superadmin
          </span>
          <span className="h-[1px] w-10 bg-[#6B665D]" />
        </div>
        <h1 className="text-[32px] font-extrabold tracking-tight text-[#F4EFE6]">
          Penunjukan Ketua &amp; laporan
        </h1>
      </div>

      {pesan?.jenis === 'sukses' && (
        <div
          role="status"
          className="mb-5 px-4 py-3 rounded-xl text-[13px] border bg-[#1A261E] border-[#2E593B] text-[#B7E4C7]"
        >
          {pesan.teks}
        </div>
      )}

      {/* 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Card: Tunjuk Ketua */}
          <div className="bg-[#1B1A18] border border-[#2C2A27] rounded-2xl p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <h2 className="text-[16px] font-semibold text-[#F4EFE6]">
                Tunjuk Ketua Acara
              </h2>
              <span className="text-[12px] text-[#9E988E]">
                {accounts.filter((a) => a.can_chair).length} Ketua aktif
              </span>
            </div>

            <form
              onSubmit={handleTunjukKetua}
              className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
            >
              <div className="flex-1">
                <label htmlFor="akun-email-akun-terdaftar" className="block text-[12px] font-medium text-[#BDB7AC] mb-1.5">
                  Email akun terdaftar
                </label>
                <input
                  id="akun-email-akun-terdaftar"
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="nurul.h@kampus.ac.id"
                  className="w-full px-3.5 py-2.5 bg-[#111110] border border-[#34322E] rounded-xl text-[13.5px] text-[#F2EEE6] placeholder-[#6B665D] focus:outline-none focus:border-[#EFE5D1]"
                />
              </div>
              <button
                type="submit"
                disabled={submittingChair}
                className="px-6 py-2.5 bg-[#EFE5D1] hover:bg-[#E5D7BC] text-[#171614] text-[13.5px] font-semibold rounded-xl transition disabled:opacity-50 shrink-0"
              >
                {submittingChair ? 'Menunjuk...' : 'Tunjuk'}
              </button>
            </form>

            <p className="text-[12px] text-[#8F897F] mt-4 leading-relaxed">
              Akun yang diberi akses Ketua dapat membuat acara baru dan melengkapi lokasi, jadwal, serta instruksi pembayaran dari akunnya.
            </p>
          </div>

          {/* Search Bar Akun */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchAccounts(search, 0);
            }}
            className="flex gap-2.5"
          >
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau email akun..."
              className="flex-1 px-4 py-2.5 bg-[#1B1A18] border border-[#2C2A27] rounded-xl text-[13.5px] text-[#F2EEE6] placeholder-[#6B665D] focus:outline-none focus:border-[#EFE5D1]"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 bg-[#2A2825] hover:bg-[#383530] text-[#F2EEE6] text-[13px] font-medium rounded-xl transition disabled:opacity-50"
            >
              {loading ? 'Mencari...' : 'Cari'}
            </button>
          </form>

          {/* Table: Daftar Akun */}
          <div className="bg-[#1B1A18] border border-[#2C2A27] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13.5px]">
                <thead className="border-b border-[#2C2A27] text-[12px] text-[#8F897F] font-medium">
                  <tr>
                    <th className="px-5 py-3.5">Akun</th>
                    <th className="px-5 py-3.5">Peran</th>
                    <th className="px-5 py-3.5">Laporan</th>
                    <th className="px-5 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#262522]">
                  {accounts.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-8 text-center text-[#8F897F]">
                        Tidak ada akun ditemukan.
                      </td>
                    </tr>
                  ) : (
                    accounts.map((akun) => (
                      <tr key={akun.user_id} className="hover:bg-[#22201D] transition">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-[#F4EFE6]">
                            {akun.full_name || '-'}
                          </p>
                          <p className="text-[12px] text-[#8F897F]">{akun.email}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          {akun.is_superadmin ? (
                            <span className="text-[12px] px-2.5 py-0.5 rounded-full bg-[#2A2438] text-[#C8B8F0] border border-[#493D66]">
                              Superadmin
                            </span>
                          ) : akun.can_chair ? (
                            <span className="text-[12px] px-2.5 py-0.5 rounded-full bg-[#1B2B20] text-[#9ED9B2] border border-[#2F523A]">
                              Ketua
                            </span>
                          ) : (
                            <span className="text-[12px] text-[#9E988E]">
                              Tenant / User
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          {akun.verified_reports > 0 ? (
                            <span className="text-[12px] text-[#E8A87C]">
                              {akun.verified_reports} Perlu Ditinjau
                            </span>
                          ) : (
                            <span className="text-[12px] text-[#6B665D]">0</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {!akun.is_superadmin && (
                            <button
                              type="button"
                              disabled={actionEmail === akun.email}
                              onClick={() => setTargetAkses(akun)}
                              className={`px-3 py-1.5 text-[12px] font-medium rounded-lg transition disabled:opacity-50 ${
                                akun.can_chair
                                  ? 'bg-[#2A1C1C] hover:bg-[#3A2424] text-[#F2B5B5] border border-[#522E2E]'
                                  : 'bg-[#2A2825] hover:bg-[#383530] text-[#EFE5D1] border border-[#3E3B36]'
                              }`}
                            >
                              {actionEmail === akun.email
                                ? 'Memproses...'
                                : akun.can_chair
                                  ? 'Cabut'
                                  : 'Jadikan Ketua'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="px-5 py-3 border-t border-[#262522] flex items-center justify-between text-[12px] text-[#8F897F]">
              <span>Menampilkan {accounts.length} akun</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={offset === 0 || loading}
                  onClick={() =>
                    fetchAccounts(search, Math.max(0, offset - PAGE_LIMIT))
                  }
                  className="px-3 py-1 bg-[#111110] border border-[#2C2A27] rounded-lg hover:text-[#F2EEE6] disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={accounts.length < PAGE_LIMIT || loading}
                  onClick={() => fetchAccounts(search, offset + PAGE_LIMIT)}
                  className="px-3 py-1 bg-[#111110] border border-[#2C2A27] rounded-lg hover:text-[#F2EEE6] disabled:opacity-40"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Laporan menunggu tinjauan */}
        <div className="lg:col-span-4">
          <div className="bg-[#1B1A18] border border-[#2C2A27] rounded-2xl p-6">
            <div className="flex items-center gap-2.5 mb-5">
              <svg
                className="w-4 h-4 text-[#E06C6C] shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                />
              </svg>
              <h2 className="text-[15px] font-semibold text-[#F4EFE6]">
                Laporan menunggu ({pendingReports.length})
              </h2>
            </div>

            {laporanUtama ? (
              <>
                <div className="bg-[#111110] border border-[#262522] rounded-xl p-4 mb-4">
                  <p className="text-[13.5px] font-semibold text-[#F4EFE6]">
                    Tenant: {laporanUtama.tenant_name}
                  </p>
                  <p className="text-[11.5px] text-[#8F897F] mt-1">
                    Dari: {laporanUtama.reporter_name} · {laporanUtama.event_name}
                  </p>
                  <p className="text-[13px] text-[#D2CCC0] mt-3 leading-relaxed">
                    {laporanUtama.reason}
                  </p>
                </div>

                <p className="text-[12px] text-[#8F897F] leading-relaxed mb-5">
                  Jika diverifikasi, Ketua acara lain melihat penanda Perlu Ditinjau saat tenant ini mengajukan booth.
                </p>

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    disabled={reviewingId === laporanUtama.id}
                    onClick={() =>
                      handleReviewLaporan(laporanUtama.id, 'terverifikasi')
                    }
                    className="flex-1 py-2.5 px-3 bg-[#EFE5D1] hover:bg-[#E5D7BC] text-[#171614] text-[13px] font-semibold rounded-xl transition disabled:opacity-50"
                  >
                    Verifikasi
                  </button>
                  <button
                    type="button"
                    disabled={reviewingId === laporanUtama.id}
                    onClick={() => handleReviewLaporan(laporanUtama.id, 'ditolak')}
                    className="py-2.5 px-4 bg-[#2A2825] hover:bg-[#36332F] text-[#F2EEE6] text-[13px] font-medium rounded-xl transition disabled:opacity-50"
                  >
                    Tolak
                  </button>
                </div>

                <Link
                  href="/superadmin/laporan"
                  className="block text-center text-[12px] text-[#EFE5D1] hover:underline mt-4"
                >
                  Buka semua laporan →
                </Link>
              </>
            ) : (
              <div className="bg-[#111110] border border-[#262522] rounded-xl p-5 text-center">
                <p className="text-[13px] text-[#9E988E]">
                  Tidak ada laporan menunggu.
                </p>
                <Link
                  href="/superadmin/laporan"
                  className="inline-block text-[12px] text-[#EFE5D1] hover:underline mt-2"
                >
                  Lihat riwayat laporan →
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
      {targetAkses && (
        <DialogKonfirmasi
          judul={
            targetAkses.can_chair
              ? 'Cabut akses Ketua Acara?'
              : 'Berikan akses Ketua Acara?'
          }
          isi={
            <p>
              {targetAkses.can_chair
                ? `${targetAkses.email} tidak bisa lagi membuat acara baru. Acara yang sudah dibuatnya tetap dikelola olehnya.`
                : `${targetAkses.email} akan bisa membuat acara dan menjadi Ketua acara tersebut.`}
            </p>
          }
          labelKonfirmasi={
            targetAkses.can_chair ? 'Cabut akses' : 'Berikan akses'
          }
          berbahaya={targetAkses.can_chair}
          memproses={Boolean(actionEmail)}
          onBatal={() => setTargetAkses(null)}
          onKonfirmasi={handleToggleChair}
        />
      )}
      <PopupGalat pesan={pesan} onTutup={() => setPesan(null)} />
    </SuperadminLayout>
  );
}