import { useState } from 'react';
import SuperadminLayout from '@/components/superadmin/SuperadminLayout';
import BingkaiDialog from '@/components/ketua/BingkaiDialog';
import PopupGalat from '@/components/ketua/PopupGalat';
import { buatGalat } from '@/components/ketua/pesanGalat';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';

export async function getServerSideProps(context) {
  const auth = await requireUser(context);
  if (auth.redirect) return auth;

  const { supabase, claims } = auth;
  if (claims?.app_metadata?.role !== 'superadmin') {
    return { redirect: { destination: '/', permanent: false } };
  }

  const [
    { data: profil, error: errProfil },
    { data: reports, error: errReports },
    { data: events, error: errEvents },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name')
      .eq('id', claims.sub)
      .single(),
    supabase
      .from('cross_event_reports')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase.from('events').select('id, name'),
  ]);

  if (errProfil) console.error('[superadmin/laporan] Gagal memuat profil:', errProfil);
  if (errReports) console.error('[superadmin/laporan] Gagal memuat laporan:', errReports);
  if (errEvents) console.error('[superadmin/laporan] Gagal memuat events:', errEvents);

  const userIds = Array.from(
    new Set(
      (reports || [])
        .flatMap((r) => [r.tenant_id, r.reported_by, r.reviewed_by])
        .filter(Boolean)
    )
  );

  let profilesMap = {};
  if (userIds.length > 0) {
    const { data: profileList, error: errProfiles } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', userIds);
    if (errProfiles) {
      console.error('[superadmin/laporan] Gagal memuat profiles:', errProfiles);
    }
    (profileList || []).forEach((p) => {
      profilesMap[p.id] = p;
    });
  }

  const eventsMap = {};
  (events || []).forEach((ev) => {
    eventsMap[ev.id] = ev;
  });

  const enrichedReports = (reports || []).map((r) => ({
    ...r,
    tenant_name: profilesMap[r.tenant_id]?.full_name || 'Tenant',
    reporter_name: profilesMap[r.reported_by]?.full_name || 'Ketua Acara',
    event_name: eventsMap[r.source_event_id]?.name || 'Acara',
  }));

  return {
    props: {
      profil: {
        id: claims.sub,
        full_name: profil?.full_name || 'Admin Kampus',
        email: claims.email || '',
      },
      initialReports: enrichedReports,
    },
  };
}

const BADGE_STATUS = {
  menunggu: 'bg-[#2E2618] text-[#F0C878] border-[#594726]',
  terverifikasi: 'bg-[#2E1A1A] text-[#F29C9C] border-[#5C2B2B]',
  ditolak: 'bg-[#242320] text-[#9E988E] border-[#383632]',
};

export default function SuperadminLaporanPage({ profil, initialReports }) {
  const supabase = createClient();
  const [reports, setReports] = useState(initialReports);
  const [filterStatus, setFilterStatus] = useState('semua');
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pesan, setPesan] = useState(null);

  const filtered = reports.filter((r) =>
    filterStatus === 'semua' ? true : r.status === filterStatus
  );

  const handleReview = async (status) => {
    if (!selected) return;
    setSubmitting(true);
    const { error } = await supabase.rpc('review_report', {
      p_report_id: selected.id,
      p_status: status,
      p_note: note.trim() || null,
    });
    setSubmitting(false);
    if (error) {
      setPesan(
        buatGalat(
          status === 'terverifikasi'
            ? 'Laporan gagal diverifikasi'
            : 'Laporan gagal ditolak',
          error
        )
      );
      return;
    }
    setReports((prev) =>
      prev.map((r) =>
        r.id === selected.id
          ? { ...r, status, review_note: note.trim() || null }
          : r
      )
    );
    setSelected(null);
  };

  return (
    <SuperadminLayout profil={profil} activeMenu="laporan">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <span className="text-[11px] font-semibold tracking-[0.18em] text-[#A8A297] uppercase">
            Superadmin
          </span>
          <span className="h-[1px] w-10 bg-[#6B665D]" />
        </div>
        <h1 className="text-[32px] font-extrabold tracking-tight text-[#F4EFE6]">
          Laporan lintas acara
        </h1>
      </div>

      {/* Filter */}
      <div className="flex flex-wrap gap-2 mb-5">
        {['semua', 'menunggu', 'terverifikasi', 'ditolak'].map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilterStatus(status)}
            className={`px-4 py-1.5 rounded-xl text-[13px] font-medium capitalize transition ${
              filterStatus === status
                ? 'bg-[#EFE5D1] text-[#171614]'
                : 'bg-[#1B1A18] text-[#BDB7AC] border border-[#2C2A27] hover:text-[#F4EFE6]'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-[#1B1A18] border border-[#2C2A27] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px]">
            <thead className="border-b border-[#2C2A27] text-[12px] text-[#8F897F]">
              <tr>
                <th className="px-6 py-3.5">Tenant</th>
                <th className="px-6 py-3.5">Acara &amp; Pelapor</th>
                <th className="px-6 py-3.5">Alasan</th>
                <th className="px-6 py-3.5">Status</th>
                <th className="px-6 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#262522]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-[#8F897F]">
                    Tidak ada laporan pada filter ini.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-[#22201D]">
                    <td className="px-6 py-4 font-semibold text-[#F4EFE6]">
                      {r.tenant_name}
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-[#E5DFD3]">{r.event_name}</p>
                      <p className="text-[12px] text-[#8F897F]">
                        Dari: {r.reporter_name}
                      </p>
                    </td>
                    <td className="px-6 py-4 text-[#C9C3B8] max-w-sm">
                      <p className="line-clamp-2">{r.reason}</p>
                      {r.review_note && (
                        <p className="text-[11.5px] text-[#8F897F] mt-1">
                          Catatan: {r.review_note}
                        </p>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-2.5 py-0.5 text-[11.5px] font-medium rounded-full border capitalize ${
                          BADGE_STATUS[r.status] || ''
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(r);
                          setNote(r.review_note || '');
                        }}
                        className="px-3.5 py-1.5 text-[12px] font-medium bg-[#2A2825] hover:bg-[#383530] text-[#F2EEE6] rounded-lg transition"
                      >
                        {r.status === 'menunggu' ? 'Tinjau' : 'Detail'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {selected && (
        <BingkaiDialog
          idJudul="judul-tinjau-laporan"
          onTutup={() => setSelected(null)}
          terkunci={submitting}
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div className="bg-[#1B1A18] border border-[#2C2A27] rounded-2xl max-w-lg w-full p-6">
            <h3
              id="judul-tinjau-laporan"
              className="text-[17px] font-semibold text-[#F4EFE6]"
            >
              Tinjau Laporan
            </h3>
            <p className="text-[13px] text-[#8F897F] mt-0.5 mb-4">
              {selected.tenant_name} — {selected.event_name}
            </p>
            <div className="bg-[#111110] border border-[#262522] rounded-xl p-4 text-[13px] text-[#D2CCC0] mb-4">
              {selected.reason}
            </div>
            <label htmlFor="laporan-catatan-tinjauan" className="block text-[12px] text-[#BDB7AC] mb-1.5">
              Catatan tinjauan (opsional)
            </label>
            <textarea
              id="laporan-catatan-tinjauan"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#111110] border border-[#34322E] rounded-xl text-[13px] text-[#F2EEE6] focus:outline-none focus:border-[#EFE5D1] mb-5"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSelected(null)}
                className="px-4 py-2 text-[13px] text-[#9E988E] hover:text-[#F4EFE6]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleReview('ditolak')}
                className="px-4 py-2 text-[13px] font-medium bg-[#2A2825] hover:bg-[#383530] text-[#F2EEE6] rounded-xl"
              >
                Tolak
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleReview('terverifikasi')}
                className="px-4 py-2 text-[13px] font-semibold bg-[#EFE5D1] hover:bg-[#E5D7BC] text-[#171614] rounded-xl"
              >
                Verifikasi laporan
              </button>
            </div>
          </div>
        </BingkaiDialog>
      )}
      <PopupGalat pesan={pesan} onTutup={() => setPesan(null)} />
    </SuperadminLayout>
  );
}