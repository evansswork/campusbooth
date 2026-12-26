import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Ikon, Logo } from './Icon';
import { createClient } from '@/lib/supabase/component';

function formatRentangTanggalAcara(startStr, endStr) {
  if (!startStr) return 'jadwal belum diatur';
  const parseDate = (val) =>
    typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)
      ? new Date(`${val}T00:00:00`)
      : new Date(val);

  const s = parseDate(startStr);
  const e = endStr ? parseDate(endStr) : s;
  if (Number.isNaN(s.getTime())) return 'jadwal belum diatur';

  const bulanS = s.toLocaleDateString('id-ID', { month: 'short' });
  const bulanE = e.toLocaleDateString('id-ID', { month: 'short' });
  const tahunE = e.getFullYear();

  if (
    s.getDate() === e.getDate() &&
    s.getMonth() === e.getMonth() &&
    s.getFullYear() === e.getFullYear()
  ) {
    return `${s.getDate()} ${bulanS} ${tahunE}`;
  }
  if (bulanS === bulanE && s.getFullYear() === e.getFullYear()) {
    return `${s.getDate()}–${e.getDate()} ${bulanE} ${tahunE}`;
  }
  return `${s.getDate()} ${bulanS} – ${e.getDate()} ${bulanE} ${tahunE}`;
}

function getLabelSubInfoAcara(item) {
  const ev = item.events || {};
  const rentang = formatRentangTanggalAcara(ev.start_date, ev.end_date);

  if (item.role === 'ketua') {
    const labelStatus =
      ev.status === 'published'
        ? 'Terbit'
        : ev.status === 'finished'
        ? 'Selesai'
        : ev.status === 'cancelled'
        ? 'Dibatalkan'
        : 'Draf';
    return `${labelStatus} · ${rentang}`;
  }

  const izin = [];
  if (item.can_edit_map) izin.push('atur denah');
  if (item.can_verify_payment) izin.push('verifikasi bayar');
  const teksIzin =
    izin.length > 0 ? `Izin ${izin.join(' & ')}` : 'Akses panitia';

  return `${teksIzin} · ${rentang}`;
}

function getLabelPeranSwitcher(isKetua, canEditMap, canVerifyPayment) {
  if (isKetua) return 'Kamu: Ketua Acara';
  const daftarIzin = [];
  if (canVerifyPayment) daftarIzin.push('verifikasi');
  if (canEditMap) daftarIzin.push('denah');
  if (daftarIzin.length === 0) return 'Kamu: Panitia';
  return `Kamu: Panitia (${daftarIzin.join(' & ')})`;
}

export default function KetuaLayout({
  children,
  acara,
  acaraSaya = [],
  member,
  profil,
}) {
  const router = useRouter();
  const { eventId } = router.query;
  const currentEventId = acara?.slug || acara?.id || eventId || '';

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [petaTanggalEvents, setPetaTanggalEvents] = useState({});
  const dropdownRef = useRef(null);

  useEffect(() => {
    let aktif = true;
    const idsBelumAdaTanggal = (acaraSaya || [])
      .map((item) => item.events)
      .filter((ev) => ev && ev.id && !ev.start_date && !petaTanggalEvents[ev.id])
      .map((ev) => ev.id);

    if (idsBelumAdaTanggal.length === 0) return;

    async function ambilTanggalEvents() {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('events')
          .select('id, start_date, end_date, status')
          .in('id', idsBelumAdaTanggal);

        if (error) throw error;

        if (aktif && Array.isArray(data) && data.length > 0) {
          setPetaTanggalEvents((prev) => {
            const next = { ...prev };
            data.forEach((row) => {
              next[row.id] = row;
            });
            return next;
          });
        }
      } catch (err) {
        console.error('[KetuaLayout] Gagal memuat tanggal acara:', err);
      }
    }

    ambilTanggalEvents();
    return () => {
      aktif = false;
    };
  }, [acaraSaya]);

  useEffect(() => {
    function handleClickLuar(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickLuar);
    return () => document.removeEventListener('mousedown', handleClickLuar);
  }, []);

  const isKetua = !member || member.role === 'ketua';
  const canEditMap = isKetua || Boolean(member?.can_edit_map);
  const canVerifyPayment = isKetua || Boolean(member?.can_verify_payment);

  // Guard otomatis jika Panitia membuka langsung URL halaman yang bukan haknya
  useEffect(() => {
    if (!currentEventId || !member) return;
    const pathBersih = router.asPath.split('?')[0];
    const base = `/ketua/acara/${currentEventId}`;

    const terlarangUntukPanitia =
      (!isKetua &&
        (pathBersih === `${base}/acara-kontak` ||
          pathBersih === `${base}/pengajuan` ||
          pathBersih === `${base}/panitia-izin` ||
          pathBersih === `${base}/evaluasi`)) ||
      (!canEditMap && pathBersih === `${base}/denah`) ||
      (!canVerifyPayment && pathBersih === `${base}/pembayaran`);

    if (terlarangUntukPanitia) {
      router.replace(base);
    }
  }, [
    currentEventId,
    member,
    isKetua,
    canEditMap,
    canVerifyPayment,
    router,
  ]);

  const allMenus = [
    {
      label: 'Dashboard',
      href: `/ketua/acara/${currentEventId}`,
      ikon: 'dashboard',
      visible: true,
    },
    {
      label: 'Acara & kontak',
      href: `/ketua/acara/${currentEventId}/acara-kontak`,
      ikon: 'acara',
      visible: isKetua,
    },
    {
      label: 'Editor denah',
      href: `/ketua/acara/${currentEventId}/denah`,
      ikon: 'denah',
      visible: canEditMap,
    },
    {
      label: 'Pengajuan',
      href: `/ketua/acara/${currentEventId}/pengajuan`,
      ikon: 'pengajuan',
      visible: isKetua,
    },
    {
      label: 'Pembayaran',
      href: `/ketua/acara/${currentEventId}/pembayaran`,
      ikon: 'pembayaran',
      visible: canVerifyPayment,
    },
    {
      label: 'Panitia & izin',
      href: `/ketua/acara/${currentEventId}/panitia-izin`,
      ikon: 'panitia',
      visible: isKetua,
    },
    {
      label: 'Setelah acara',
      href: `/ketua/acara/${currentEventId}/evaluasi`,
      ikon: 'evaluasi',
      visible: isKetua,
    },
  ];

  const visibleMenus = allMenus.filter((item) => item.visible);

  const displayName = profil?.full_name || 'Pengguna';
  const displayEmail = profil?.email || '';
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/masuk');
  }

  return (
    <div className="min-h-screen flex bg-[#F7F6F3] text-[#171715]">
      {/* Header Mobile */}
      <div className="md:hidden fixed top-0 inset-x-0 z-30 h-14 bg-[#171715] text-white px-4 flex items-center justify-between">
        <Link
          href="/ketua/acara"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5"
        >
          <Logo />
          <span className="font-semibold tracking-wide text-sm text-[#E5D5BC]">
            CAMPUSBOOTH
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="px-2.5 py-1.5 rounded-lg bg-white/10 text-xs font-medium"
        >
          {mobileOpen ? 'Tutup' : 'Menu'}
        </button>
      </div>

      {/* Overlay Mobile */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-30 bg-black/50"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed md:sticky md:top-0 md:h-screen inset-y-0 left-0 z-40 w-[270px] shrink-0 bg-[#171715] text-white flex flex-col justify-between transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="min-h-0 flex flex-col overflow-y-auto md:overflow-visible">
          {/* Brand Logo */}
          <Link
            href="/ketua/acara"
            onClick={() => {
              setDropdownOpen(false);
              setMobileOpen(false);
            }}
            className="shrink-0 px-6 pt-6 pb-4 flex items-center gap-3 hover:opacity-90 transition"
          >
            <Logo />
            <span className="text-xs font-bold tracking-[0.18em] text-[#E5D5BC]">
              CAMPUSBOOTH
            </span>
          </Link>

          {/* Keluar dari acara ini: tombol, bukan item menu */}
          <div className="shrink-0 px-4 mb-3">
            <Link
              href="/ketua"
              onClick={() => {
                setDropdownOpen(false);
                setMobileOpen(false);
              }}
              className="w-full h-9 flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-[#2C2A27] bg-[#1B1A18] hover:bg-[#262522] hover:border-[#3E3B36] text-[13px] font-semibold text-[#EFE5D1] transition"
            >
              <Ikon nama="kiri" size={16} />
              <span>Keluar ke daftar acara</span>
            </Link>
          </div>

          {/* Switcher Acara & Peran (K20) */}
          <div ref={dropdownRef} className="shrink-0 px-4 mb-4 relative">
            <button
              type="button"
              onClick={() => setDropdownOpen((prev) => !prev)}
              className={`w-full text-left p-3 rounded-xl bg-white/5 hover:bg-white/10 border transition flex items-center justify-between gap-2 ${
                dropdownOpen ? 'border-[#C9A97A]' : 'border-white/10'
              }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">
                  {acara?.name || 'Pilih Acara'}
                </p>
                <p className="text-xs text-white/60 mt-0.5 truncate">
                  {getLabelPeranSwitcher(isKetua, canEditMap, canVerifyPayment)}
                </p>
              </div>
              <span
                className={`text-white/60 shrink-0 transition-transform ${
                  dropdownOpen ? 'rotate-180' : ''
                }`}
              >
                <Ikon nama="bawah" size={16} />
              </span>
            </button>

            {/* Menu Popover K20: Pindah Acara & Peran */}
            {dropdownOpen && (
              <div className="md:absolute md:left-4 md:top-full mt-2 w-full md:w-[310px] z-50 rounded-2xl bg-[#1E1D1B] border border-[#322F2B] shadow-2xl p-3 space-y-2.5">
                <p className="px-2 pt-0.5 text-[11px] font-semibold text-[#8C857B]">
                  Acara dan peranmu
                </p>

                {acaraSaya.length > 0 ? (
                  <div className="max-h-60 overflow-y-auto space-y-1.5">
                    {acaraSaya.map((item) => {
                      const ev = item.events;
                      if (!ev) return null;
                      const targetSlug = ev.slug || ev.id;
                      const isCurrent =
                        ev.id === acara?.id || targetSlug === currentEventId;
                      const roleKetua = item.role === 'ketua';

                      const evLengkap = {
                        ...ev,
                        ...(petaTanggalEvents[ev.id] || {}),
                        ...(isCurrent && acara ? acara : {}),
                      };

                      const itemLengkap = { ...item, events: evLengkap };

                      return (
                        <Link
                          key={ev.id}
                          href={`/ketua/acara/${targetSlug}`}
                          onClick={() => {
                            setDropdownOpen(false);
                            setMobileOpen(false);
                          }}
                          className={`rounded-xl px-3 py-2.5 flex items-center justify-between gap-2.5 transition ${
                            isCurrent
                              ? 'bg-[#292724] border border-[#3E3A34]'
                              : 'hover:bg-[#252421] border border-transparent'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#F5F2EC] truncate">
                              {evLengkap.name}
                            </p>
                            <p className="text-[11px] text-[#9D968C] truncate mt-0.5">
                              {getLabelSubInfoAcara(itemLengkap)}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                roleKetua
                                  ? 'bg-[#2D2B27] text-[#E6E1D8]'
                                  : 'bg-[#20293D] border border-[#303F61] text-[#9AB3EC]'
                              }`}
                            >
                              {roleKetua ? 'Ketua' : 'Panitia'}
                            </span>
                            {isCurrent && (
                              <span className="text-xs font-bold text-[#E5D5BC]">
                                ✓
                              </span>
                            )}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <p className="px-2 py-1.5 text-xs text-white/50">
                    Belum ada acara terdaftar.
                  </p>
                )}

                <div className="border-t border-white/10 pt-2 space-y-1">
                  {currentEventId && (
                    <Link
                      href={`/acara/${currentEventId}`}
                      onClick={() => {
                        setDropdownOpen(false);
                        setMobileOpen(false);
                      }}
                      className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#D6D0C7] hover:bg-white/10 hover:text-white transition"
                    >
                      <svg
                        className="w-4 h-4 text-[#9D968C] shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                      <span>Lihat halaman publik acara ini</span>
                    </Link>
                  )}

                  <Link
                    href="/ketua"
                    onClick={() => {
                      setDropdownOpen(false);
                      setMobileOpen(false);
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#D6D0C7] hover:bg-white/10 hover:text-white transition"
                  >
                    <svg
                      className="w-4 h-4 text-[#9D968C] shrink-0"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <rect x="3" y="3" width="7" height="7" rx="1.5" />
                      <rect x="14" y="3" width="7" height="7" rx="1.5" />
                      <rect x="3" y="14" width="7" height="7" rx="1.5" />
                      <rect x="14" y="14" width="7" height="7" rx="1.5" />
                    </svg>
                    <span>Semua acara &amp; Draf</span>
                  </Link>
                </div>

                <p className="px-2 pb-0.5 text-[10px] text-[#7D766D] leading-relaxed">
                  Peran berlaku per acara. Di acara tempatmu jadi Ketua atau
                  panitia, tombol Ajukan booth nonaktif.
                </p>
              </div>
            )}
          </div>

          {/* Navigasi Utama (K21) */}
          <nav className="shrink-0 md:shrink md:min-h-0 px-3 space-y-1 overflow-y-auto">
            {visibleMenus.map((item) => {
              const isActive = router.asPath.split('?')[0] === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition ${
                    isActive
                      ? 'bg-[#E5D5BC] text-[#171715] font-semibold'
                      : 'text-white/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Ikon nama={item.ikon} size={18} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Kartu Profil Bawah */}
        <div className="shrink-0 p-4 border-t border-white/10">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#E5D5BC]/20 text-[#E5D5BC] flex items-center justify-center text-xs font-bold shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{displayName}</p>
                <p className="text-xs text-white/50 truncate">{displayEmail}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1B1A18] hover:bg-[#262522] border border-[#2C2A27] hover:border-[#6B2A2A] text-[13px] font-medium text-[#EFE5D1] hover:text-[#F5B7B7] transition shrink-0"
            >
              Keluar
            </button>
          </div>
        </div>
      </aside>

      {/* Konten Halaman */}
      <main className="flex-1 min-w-0 pt-14 md:pt-0">{children}</main>
    </div>
  );
}