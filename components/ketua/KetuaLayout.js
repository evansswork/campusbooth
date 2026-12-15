import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Ikon, Logo } from './Icon';
import { createClient } from '@/lib/supabase/component';

export default function KetuaLayout({
  children,
  acara,
  acaraSaya = [],
  member,
  profil,
}) {
  const router = useRouter();
  const { eventId } = router.query;
  const currentEventId = acara?.slug || acara?.id || eventId || 'demo';

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const isKetua = !member || member.role === 'ketua';
  const canEditMap = isKetua || Boolean(member?.can_edit_map);
  const canVerifyPayment = isKetua || Boolean(member?.can_verify_payment);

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
      visible: true,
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
      visible: true,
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
      visible: true,
    },
  ];

  const visibleMenus = allMenus.filter((item) => item.visible);

  const displayName = profil?.full_name || 'Dimas Pratama';
  const displayEmail = profil?.email || 'dimas@kampus.ac.id';
  const initials = displayName
    .split(' ')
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
        className={`fixed md:sticky md:top-0 md:h-screen md:overflow-y-auto inset-y-0 left-0 z-40 w-[270px] shrink-0 bg-[#171715] text-white flex flex-col justify-between transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div>
          {/* Brand Logo */}
          <Link
            href="/ketua/acara"
            onClick={() => {
              setDropdownOpen(false);
              setMobileOpen(false);
            }}
            className="px-6 pt-6 pb-4 flex items-center gap-3 hover:opacity-90 transition"
          >
            <Logo />
            <span className="text-xs font-bold tracking-[0.18em] text-[#E5D5BC]">
              CAMPUSBOOTH
            </span>
          </Link>

          {/* Switcher Acara (K20) */}
          <div className="px-4 mb-4 relative">
            <button
              type="button"
              onClick={() => setDropdownOpen(!dropdownOpen)}
              className="w-full text-left p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">
                  {acara?.name || 'Bazar Kampus 2026'}
                </p>
                <p className="text-xs text-white/60 mt-0.5">
                  Kamu: {isKetua ? 'Ketua Acara' : 'Panitia'}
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

            {dropdownOpen && (
              <div className="mt-1.5 rounded-xl bg-[#242421] border border-white/10 shadow-xl overflow-hidden">
                {acaraSaya.length > 0 && (
                  <div className="max-h-48 overflow-y-auto py-1">
                    {acaraSaya.map((item) => {
                      const ev = item.events;
                      if (!ev) return null;
                      const targetSlug = ev.slug || ev.id;
                      const isCurrent = targetSlug === currentEventId;
                      return (
                        <Link
                          key={ev.id}
                          href={`/ketua/acara/${targetSlug}`}
                          onClick={() => {
                            setDropdownOpen(false);
                            setMobileOpen(false);
                          }}
                          className={`block px-3.5 py-2 text-xs hover:bg-white/10 ${
                            isCurrent
                              ? 'text-[#E5D5BC] font-semibold'
                              : 'text-white/80'
                          }`}
                        >
                          <div className="truncate">{ev.name}</div>
                          <div className="text-[11px] text-white/50 capitalize">
                            {item.role === 'ketua' ? 'Ketua Acara' : 'Panitia'}{' '}
                            • {ev.status}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
                <Link
                  href="/ketua/acara"
                  onClick={() => {
                    setDropdownOpen(false);
                    setMobileOpen(false);
                  }}
                  className="block px-3.5 py-2.5 text-xs font-medium text-[#E5D5BC] hover:bg-white/10 border-t border-white/10"
                >
                  ← Semua acara &amp; draf baru
                </Link>
              </div>
            )}
          </div>

          {/* Navigasi Utama (K21) */}
          <nav className="px-3 space-y-1">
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
        <div className="p-4 border-t border-white/10">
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
              className="px-2.5 py-1.5 rounded-lg text-xs text-white/70 hover:text-white hover:bg-white/10 transition shrink-0"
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