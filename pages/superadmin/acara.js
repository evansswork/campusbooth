import { useState } from 'react';
import Link from 'next/link';
import SuperadminLayout from '@/components/superadmin/SuperadminLayout';
import { requireUser } from '@/lib/supabase/require-user';

const LABEL_STATUS = {
  draft: 'Draf',
  published: 'Terbit',
  finished: 'Selesai',
  cancelled: 'Dibatalkan',
};

const BADGE_STATUS = {
  draft: 'bg-[#242320] text-[#BDB7AC] border-[#383632]',
  published: 'bg-[#1B2B20] text-[#9ED9B2] border-[#2F523A]',
  finished: 'bg-[#21252E] text-[#A8C1E8] border-[#343E52]',
  cancelled: 'bg-[#2E1A1A] text-[#F29C9C] border-[#5C2B2B]',
};

function formatTanggal(dateStr) {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
}

export async function getServerSideProps(context) {
  const auth = await requireUser(context);
  if (auth.redirect) return auth;

  const { supabase, claims } = auth;
  if (claims?.app_metadata?.role !== 'superadmin') {
    return { redirect: { destination: '/', permanent: false } };
  }

  const [
    { data: profil, error: errProfil },
    { data: events, error: errEvents },
    { data: ketuaMembers, error: errKetua },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name')
      .eq('id', claims.sub)
      .single(),
    supabase
      .from('events')
      .select('id, slug, name, location, status, start_date, end_date, created_at')
      .order('created_at', { ascending: false }),
    supabase
      .from('event_members')
      .select('event_id, user_id, profiles!event_members_user_id_fkey(full_name)')
      .eq('role', 'ketua'),
  ]);

  if (errProfil) console.error('[superadmin/acara] Gagal memuat profil:', errProfil);
  if (errEvents) console.error('[superadmin/acara] Gagal memuat events:', errEvents);
  if (errKetua) console.error('[superadmin/acara] Gagal memuat ketuaMembers:', errKetua);

  const ketuaMap = {};
  (ketuaMembers || []).forEach((m) => {
    ketuaMap[m.event_id] = m.profiles?.full_name || 'Ketua';
  });

  const acaraList = (events || []).map((ev) => ({
    ...ev,
    ketua_name: ketuaMap[ev.id] || null,
  }));

  return {
    props: {
      profil: {
        id: claims.sub,
        full_name: profil?.full_name || 'Admin Kampus',
        email: claims.email || '',
      },
      events: acaraList,
    },
  };
}

export default function SuperadminAcaraPage({ profil, events }) {
  const [filterStatus, setFilterStatus] = useState('semua');
  const [search, setSearch] = useState('');

  const filtered = events.filter((ev) => {
    const cocokStatus =
      filterStatus === 'semua' ? true : ev.status === filterStatus;
    const q = search.trim().toLowerCase();
    const cocokCari =
      !q ||
      ev.name?.toLowerCase().includes(q) ||
      ev.location?.toLowerCase().includes(q) ||
      ev.ketua_name?.toLowerCase().includes(q);
    return cocokStatus && cocokCari;
  });

  return (
    <SuperadminLayout profil={profil} activeMenu="acara">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <span className="text-[11px] font-semibold tracking-[0.18em] text-[#A8A297] uppercase">
            Superadmin
          </span>
          <span className="h-[1px] w-10 bg-[#6B665D]" />
        </div>
        <h1 className="text-[32px] font-extrabold tracking-tight text-[#F4EFE6]">
          Semua acara
        </h1>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {['draft', 'published', 'finished', 'cancelled'].map((st) => (
          <div
            key={st}
            className="bg-[#1B1A18] border border-[#2C2A27] rounded-xl px-4 py-3"
          >
            <p className="text-[11.5px] text-[#8F897F]">{LABEL_STATUS[st]}</p>
            <p className="text-[22px] font-bold text-[#F4EFE6] mt-0.5">
              {events.filter((e) => e.status === st).length}
            </p>
          </div>
        ))}
      </div>

      {/* Filter & Search */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5 justify-between">
        <div className="flex flex-wrap gap-2">
          {['semua', 'published', 'draft', 'finished', 'cancelled'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`px-3.5 py-1.5 rounded-xl text-[13px] font-medium transition ${
                filterStatus === st
                  ? 'bg-[#EFE5D1] text-[#171614]'
                  : 'bg-[#1B1A18] text-[#BDB7AC] border border-[#2C2A27] hover:text-[#F4EFE6]'
              }`}
            >
              {st === 'semua' ? 'Semua' : LABEL_STATUS[st]}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari acara, lokasi, atau ketua..."
          className="sm:w-64 px-3.5 py-1.5 bg-[#1B1A18] border border-[#2C2A27] rounded-xl text-[13px] text-[#F2EEE6] placeholder-[#6B665D] focus:outline-none focus:border-[#EFE5D1]"
        />
      </div>

      {/* Tabel */}
      <div className="bg-[#1B1A18] border border-[#2C2A27] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px]">
            <thead className="border-b border-[#2C2A27] text-[12px] text-[#8F897F] font-medium">
              <tr>
                <th className="px-6 py-3.5">Acara</th>
                <th className="px-6 py-3.5">Ketua</th>
                <th className="px-6 py-3.5">Tanggal</th>
                <th className="px-6 py-3.5">Status</th>
                <th className="px-6 py-3.5 text-right">Halaman</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#262522]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-[#8F897F]">
                    Tidak ada acara yang cocok.
                  </td>
                </tr>
              ) : (
                filtered.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[#22201D] transition">
                    <td className="px-6 py-4">
                      <p className="font-semibold text-[#F4EFE6]">{ev.name}</p>
                      <p className="text-[12px] text-[#8F897F]">
                        {ev.location || '-'}
                      </p>
                    </td>
                    <td className="px-6 py-4">
                      {ev.ketua_name ? (
                        <span className="text-[#D2CCC0]">{ev.ketua_name}</span>
                      ) : (
                        <span className="text-[#E09F9F]">Belum ditunjuk</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-[#C9C3B8]">
                      {formatTanggal(ev.start_date)}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-2.5 py-0.5 text-[11.5px] font-medium rounded-full border ${
                          BADGE_STATUS[ev.status] || ''
                        }`}
                      >
                        {LABEL_STATUS[ev.status] || ev.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      {ev.status !== 'draft' ? (
                        <Link
                          href={`/acara/${ev.slug || ev.id}`}
                          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1B1A18] hover:bg-[#262522] border border-[#2C2A27] hover:border-[#3E3B36] text-[13px] font-medium text-[#EFE5D1] transition"
                        >
                          Lihat publik
                        </Link>
                      ) : (
                        <span className="text-[12px] text-[#6B665D]">Draf</span>
                      )}
                    </td>
                  </tr>
               ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </SuperadminLayout>
  );
}