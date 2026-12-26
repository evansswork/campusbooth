import Link from 'next/link';
import { useRouter } from 'next/router';
import { createClient } from '@/lib/supabase/component';

export default function SuperadminLayout({
  children,
  profil,
  activeMenu = 'ketua',
}) {
  const router = useRouter();
  const supabase = createClient();

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/masuk');
  };

  const inisial = (profil?.full_name || 'AK')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const navItems = [
    {
      key: 'ketua',
      href: '/superadmin/akun',
      label: 'Penunjukan Ketua',
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a4 4 0 00-4-4h-1m-4 6H2v-2a4 4 0 014-4h6a4 4 0 014 4v2zM9 11a4 4 0 100-8 4 4 0 000 8zm8-4a3 3 0 11-6 0" />
        </svg>
      ),
    },
    {
      key: 'laporan',
      href: '/superadmin/laporan',
      label: 'Laporan lintas acara',
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
        </svg>
      ),
    },
    {
      key: 'acara',
      href: '/superadmin/acara',
      label: 'Semua acara',
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-[#111110] text-[#F2EEE6] flex flex-col md:flex-row font-sans">
      {/* Sidebar */}
      <aside className="w-full md:w-[248px] bg-[#111110] border-b md:border-b-0 md:border-r border-[#262522] flex flex-col justify-between shrink-0 md:sticky md:top-0 md:h-screen">        
        <div className="p-5">
          {/* Logo */}
          <div className="flex items-center gap-2.5 mb-5">
            <div className="w-6 h-6 rounded-[6px] border border-[#F0E6D2] grid grid-cols-2 gap-[2px] p-[3px]">
              <span className="border border-[#F0E6D2] rounded-[1px]" />
              <span className="border border-[#F0E6D2] rounded-[1px]" />
              <span className="border border-[#F0E6D2] rounded-[1px]" />
              <span className="border border-[#F0E6D2] rounded-[1px]" />
            </div>
            <span className="text-[14px] font-bold tracking-[0.14em] text-[#F2EEE6]">
              CAMPUSBOOTH
            </span>
          </div>
        <div className="flex items-center gap-2.5 mb-5">

          {/* Kembali ke beranda publik */}
          <Link
            href="/"
            className="mb-5 inline-flex w-full items-center justify-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1B1A18] hover:bg-[#262522] border border-[#2C2A27] hover:border-[#3E3B36] text-[13px] font-medium text-[#EFE5D1] transition"
          >
            <span>←</span>
            <span>Kembali ke beranda publik</span>
          </Link>
            <span className="text-[14px] font-bold tracking-[0.14em] text-[#F2EEE6]">
              CAMPUSBOOTH
            </span>
          </div>

          {/* Role Card */}
          <div className="bg-[#1B1A18] border border-[#2C2A27] rounded-xl px-4 py-3 mb-5">
            <p className="text-[13px] font-semibold text-[#F2EEE6]">Superadmin</p>
            <p className="text-[12px] text-[#9E988E] mt-0.5">Akses semua acara</p>
          </div>

          {/* Navigation */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const aktif = activeMenu === item.key;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] font-medium transition ${
                    aktif
                      ? 'bg-[#EFE5D1] text-[#171614]'
                      : 'text-[#BDB7AC] hover:bg-[#1B1A18] hover:text-[#F2EEE6]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Profile Footer */}
        <div className="p-4 border-t border-[#262522] space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#3A3834] text-[#F2EEE6] flex items-center justify-center text-xs font-bold shrink-0">
              {inisial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-[#F2EEE6] truncate">
                {profil?.full_name || 'Admin Kampus'}
              </p>
              <p
                title={profil?.email || ''}
                className="text-[11.5px] text-[#9E988E] truncate"
              >
                {profil?.email || ''}
              </p>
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

      {/* Main Content */}
      <main className="flex-1 p-5">{children}</main>
    </div>
  );
}