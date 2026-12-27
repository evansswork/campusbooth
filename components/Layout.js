import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/component'
import { inisialNama } from '@/lib/label'
import { ambilNotifDibaca, labelWaktuRelatif, simpanNotifDibaca, susunNotifikasi } from '@/lib/notifikasi'
import { Badge, ButtonLink, Icon, Logo } from '@/components/ui'

export function useUser() {
  const [user, setUser] = useState(undefined) // undefined = belum dicek
  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data }) => setUser(data.user ?? null))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null))
    return () => sub.subscription.unsubscribe()
  }, [])
  return user
}

function useNavData(user) {
  const uid = user?.id ?? null
  const [state, setState] = useState({ uid: null, profil: null, memberships: [], notifs: [], dibaca: {}, galat: false })

  useEffect(() => {
    if (!uid) return
    let aktif = true
    const supabase = createClient()
    Promise.all([
      supabase.from('profiles').select('id, full_name, phone_wa').eq('id', uid).maybeSingle(),
      supabase
        .from('event_members')
        .select('event_id, role, can_edit_map, can_verify_payment, created_at, events(id, name, slug, status)')
        .eq('user_id', uid),
      supabase
        .from('applications')
        .select('id, event_id, status, business_name, amount, price_snapshot, payment_deadline, reservation_number, rejected_reason, cancel_reason, refund_bank, refunded_at, decided_at, verified_at, created_at, updated_at, events(name, slug, status), booths(code), payment_proofs(id, status, rejected_reason, resubmit_deadline, uploaded_at, reviewed_at), booth_designs(reset_at, reset_reason), event_feedback(id)')
        .eq('tenant_id', uid)
        .order('updated_at', { ascending: false })
        .limit(12),
    ]).then(([profRes, memRes, appRes]) => {
      if (!aktif) return
      const gagal = profRes.error || memRes.error || appRes.error
      if (gagal) console.error('Gagal memuat menu akun:', gagal.message)
      const memberships = memRes.data ?? []
      const notifs = susunNotifikasi({ applications: appRes.data ?? [], memberships })
      setState({
        uid,
        profil: profRes.data ?? null,
        memberships,
        notifs,
        dibaca: ambilNotifDibaca(),
        galat: Boolean(gagal),
      })
    })
    return () => {
      aktif = false
    }
  }, [uid])

  const tandaiSemua = useCallback(() => {
    setState((prev) => {
      const baru = { ...prev.dibaca }
      for (const n of prev.notifs) baru[n.id] = true
      simpanNotifDibaca(baru)
      return { ...prev, dibaca: baru }
    })
  }, [])

  const tandaiSatu = useCallback((id) => {
    setState((prev) => {
      const baru = { ...prev.dibaca, [id]: true }
      simpanNotifDibaca(baru)
      return { ...prev, dibaca: baru }
    })
  }, [])

  const kosong = { profil: null, memberships: [], notifs: [], dibaca: {}, galat: false }
  const aktifState = uid && state.uid === uid ? state : kosong
  return { ...aktifState, tandaiSemua, tandaiSatu }
}

const DOT_NOTIF = {
  tersedia: 'bg-tersedia',
  dipesan: 'bg-dipesan',
  danger: 'bg-danger',
  info: 'bg-info',
  gold: 'bg-primary',
}

export default function Layout({
  title,
  children,
  lebar = 'max-w-[1280px]',
  tanpaPadding = false,
  sembunyikanFooter = false,
}) {
  const router = useRouter()
  const user = useUser()
  const { profil, memberships, notifs, dibaca, galat: galatMenu, tandaiSemua, tandaiSatu } = useNavData(user)
  const [panelTerbuka, setPanelTerbuka] = useState({ jenis: null, path: '' })
  const notifRef = useRef(null)
  const akunRef = useRef(null)
  const panelNotif = panelTerbuka.jenis === 'notif' && panelTerbuka.path === router.asPath
  const panelAkun = panelTerbuka.jenis === 'akun' && panelTerbuka.path === router.asPath

  useEffect(() => {
    function tutupLuar(e) {
      if (
        (notifRef.current && !notifRef.current.contains(e.target)) &&
        (akunRef.current && !akunRef.current.contains(e.target))
      ) {
        setPanelTerbuka({ jenis: null, path: '' })
      }
    }
    document.addEventListener('mousedown', tutupLuar)
    return () => document.removeEventListener('mousedown', tutupLuar)
  }, [])

  async function keluar() {
    await createClient().auth.signOut()
    router.push('/masuk')
  }

  const namaTampil = profil?.full_name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Akun'
  const inisial = inisialNama(profil?.full_name || user?.user_metadata?.full_name, user?.email)
  const isSuperadmin = user?.app_metadata?.role === 'superadmin'
  const canChair = Boolean(user?.app_metadata?.can_chair)
  const punyaPeranPengelola = isSuperadmin || canChair || memberships.length > 0
  const belumDibaca = notifs.filter((n) => !dibaca[n.id]).length

  const hariIni = notifs.slice(0, 2)
  const sebelumnya = notifs.slice(2, 5)

  const linkKiri = [
    { href: '/', label: 'Beranda', aktif: router.pathname === '/' },
    { href: '/acara', label: 'Acara', aktif: router.pathname.startsWith('/acara') },
    { href: '/#cara-menyewa', label: 'Cara menyewa', aktif: false },
    { href: '/verifikasi', label: 'Cek surat', aktif: router.pathname.startsWith('/verifikasi') },
    { href: '/#bantuan', label: 'Bantuan', aktif: false },
  ]

  return (
    <div className="flex min-h-screen flex-col">
      <Head>
        <title>{title ? `${title} · CampusBooth` : 'CampusBooth — Sewa booth bazar kampus'}</title>
      </Head>

      {/* Top Navigation Bar (Figma 01 · Design System, D03, D21, D25) */}
      <header className="sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex shrink-0 items-center gap-5 lg:gap-6 xl:gap-8">
            <Link href="/" className="shrink-0 rounded-lg py-1 whitespace-nowrap">
              <Logo ringkas />
            </Link>
            <nav className="hidden items-center gap-4 min-[54rem]:flex lg:gap-5 xl:gap-6" aria-label="Navigasi utama">
              {linkKiri.map((m) => (
                <Link
                  key={m.href}
                  href={m.href}
                  data-aktif={m.aktif}
                  className={`cb-link-underline shrink-0 text-sm whitespace-nowrap transition-colors duration-300 ${
                    m.aktif ? 'font-semibold text-primary' : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  {m.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Kanan */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {user === null && (
              <>
                <ButtonLink href="/masuk" varian="secondary" size="sm" className="shrink-0 px-2.5 text-xs whitespace-nowrap sm:px-4 sm:text-sm">
                  Masuk
                </ButtonLink>
                <ButtonLink href="/daftar" varian="primary" size="sm" className="shrink-0 px-2.5 text-xs whitespace-nowrap sm:px-4 sm:text-sm">
                  Buat akun
                </ButtonLink>
              </>
            )}

            {user && (
              <>
                {/* Tautan Dashboard acara bila punya peran pengelola (D25) */}
                {punyaPeranPengelola && (
                  <Link
                    href={isSuperadmin ? '/superadmin/akun' : '/ketua'}
                    aria-label={isSuperadmin ? 'Panel Superadmin' : 'Dashboard acara'}
                    title={isSuperadmin ? 'Panel Superadmin' : 'Dashboard acara'}
                    className="cb-press hidden shrink-0 items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium whitespace-nowrap text-ink-2 hover:bg-surface hover:text-ink min-[54rem]:inline-flex"
                  >
                    <Icon name="grid" size={16} />
                    <span className="hidden xl:inline">{isSuperadmin ? 'Panel Superadmin' : 'Dashboard acara'}</span>
                  </Link>
                )}

                {/* Pengajuan Saya: Ketua dan panitia juga bisa jadi tenant di acara lain */}
                {!isSuperadmin && (
                  <Link
                    href="/pengajuan"
                    className={`cb-press inline-flex shrink-0 items-center gap-2 rounded-xl px-2.5 py-1.5 text-sm font-medium whitespace-nowrap sm:px-3 ${
                      router.pathname.startsWith('/pengajuan')
                        ? 'bg-surface text-primary'
                        : 'text-ink-2 hover:bg-surface hover:text-ink'
                    }`}
                    aria-label="Pengajuan Saya"
                  >
                    <Icon name="file" size={17} />
                    <span className="hidden sm:inline min-[54rem]:hidden lg:inline">Pengajuan Saya</span>
                  </Link>
                )}

                {/* Lonceng Notifikasi + Popover (D21) */}
                <div className="relative shrink-0" ref={notifRef}>
                  <button
                    type="button"
                    onClick={() =>
                      setPanelTerbuka((p) =>
                        p.jenis === 'notif' && p.path === router.asPath
                          ? { jenis: null, path: '' }
                          : { jenis: 'notif', path: router.asPath }
                      )
                    }
                    aria-label="Notifikasi"
                    aria-expanded={panelNotif}
                    className={`cb-press relative inline-flex h-9 w-9 items-center justify-center rounded-xl hover:bg-surface hover:text-ink ${
                      panelNotif ? 'bg-surface text-ink' : 'text-ink-2'
                    }`}
                  >
                    <Icon name="bell" size={18} />
                    {belumDibaca > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 isolate grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
                        <span className="cb-ping absolute inset-0 -z-10 rounded-full bg-danger" aria-hidden="true" />
                        {belumDibaca > 9 ? '9+' : belumDibaca}
                      </span>
                    )}
                  </button>

                  {panelNotif && (
                    <div className="cb-pop-in absolute right-0 mt-2 w-[340px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
                      <div className="flex items-center justify-between border-b border-line px-4 py-3">
                        <span className="font-display text-sm font-bold text-ink">Notifikasi</span>
                        {notifs.length > 0 && (
                          <button
                            type="button"
                            onClick={tandaiSemua}
                            className="text-xs font-medium text-ink-2 hover:text-primary"
                          >
                            Tandai semua dibaca
                          </button>
                        )}
                      </div>

                      {notifs.length === 0 ? (
                        <p className="px-4 py-8 text-center text-xs text-muted">
                          {galatMenu
                            ? 'Notifikasi dan peranmu belum bisa dimuat. Muat ulang halaman ini.'
                            : 'Belum ada aktivitas pengajuan atau peran.'}
                        </p>
                      ) : (
                        <div className="max-h-96 overflow-y-auto">
                          {hariIni.length > 0 && (
                            <div>
                              <p className="px-4 pt-3 pb-1 text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">
                                Terbaru
                              </p>
                              {hariIni.map((n) => (
                                <Link
                                  key={n.id}
                                  href={n.href}
                                  onClick={() => tandaiSatu(n.id)}
                                  className={`flex items-start gap-3 px-4 py-3 transition hover:bg-surface-2 ${
                                    !dibaca[n.id] ? 'bg-primary-soft/45' : ''
                                  }`}
                                >
                                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT_NOTIF[n.tone] || 'bg-primary'}`} />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-baseline justify-between gap-2">
                                      <p className="truncate text-xs font-semibold text-ink">{n.title}</p>
                                      <span className="shrink-0 text-[11px] text-muted">{labelWaktuRelatif(n.time)}</span>
                                    </div>
                                    <p className="mt-0.5 line-clamp-2 text-xs text-ink-2">{n.body}</p>
                                  </div>
                                </Link>
                              ))}
                            </div>
                          )}

                          {sebelumnya.length > 0 && (
                            <div className="border-t border-line">
                              <p className="px-4 pt-3 pb-1 text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">
                                Sebelumnya
                              </p>
                              {sebelumnya.map((n) => (
                                <Link
                                  key={n.id}
                                  href={n.href}
                                  onClick={() => tandaiSatu(n.id)}
                                  className={`flex items-start gap-3 px-4 py-3 transition hover:bg-surface-2 ${
                                    !dibaca[n.id] ? 'bg-primary-soft/35' : ''
                                  }`}
                                >
                                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT_NOTIF[n.tone] || 'bg-primary'}`} />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-baseline justify-between gap-2">
                                      <p className="truncate text-xs font-semibold text-ink">{n.title}</p>
                                      <span className="shrink-0 text-[11px] text-muted">{labelWaktuRelatif(n.time)}</span>
                                    </div>
                                    <p className="mt-0.5 line-clamp-2 text-xs text-ink-2">{n.body}</p>
                                  </div>
                                </Link>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <Link
                        href="/notifikasi"
                        className="block border-t border-line px-4 py-2.5 text-center text-xs font-semibold text-ink hover:bg-surface-2"
                      >
                        Lihat semua notifikasi
                      </Link>
                    </div>
                  )}
                </div>

                {/* Avatar Inisial + Dropdown Menu Akun & Pindah Peran (D25) */}
                <div className="relative shrink-0" ref={akunRef}>
                  <button
                    type="button"
                    onClick={() =>
                      setPanelTerbuka((p) =>
                        p.jenis === 'akun' && p.path === router.asPath
                          ? { jenis: null, path: '' }
                          : { jenis: 'akun', path: router.asPath }
                      )
                    }
                    aria-label="Menu akun"
                    aria-expanded={panelAkun}
                    className={`cb-press grid h-9 w-9 place-items-center rounded-full bg-primary font-display text-xs font-extrabold text-[#131312] hover:bg-primary-hover ${
                      panelAkun ? 'ring-2 ring-primary/40 ring-offset-2 ring-offset-bg' : ''
                    }`}
                  >
                    {inisial}
                  </button>

                  {panelAkun && (
                    <div className="cb-pop-in absolute right-0 mt-2 w-72 overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
                      <div className="border-b border-line px-4 py-3.5">
                        <p className="truncate text-sm font-semibold text-ink">{namaTampil}</p>
                        <p className="truncate text-xs text-muted">{user.email}</p>
                      </div>

                      <div className="px-2 py-2">
                        <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-medium text-muted">Peranmu</p>

                        {isSuperadmin && (
                          <Link
                            href="/superadmin/akun"
                            className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-2"
                          >
                            <span className="flex items-center gap-2.5">
                              <Icon name="shield" size={15} className="text-primary" />
                              <span>Panel Superadmin</span>
                            </span>
                            <Badge warna="gold" dot={false} className="px-2 py-0.5 text-[10px]">Admin</Badge>
                          </Link>
                        )}

                        {memberships.map((m) => {
                          const ev = Array.isArray(m.events) ? m.events[0] : m.events
                          if (!ev) return null
                          const labelPeran = m.role === 'ketua' ? 'Ketua' : 'Panitia'
                          return (
                            <Link
                              key={`${m.event_id}-${m.role}`}
                              href={`/ketua/acara/${ev.slug || ev.id}`}
                              className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-2"
                            >
                              <span className="flex min-w-0 items-center gap-2.5">
                                <Icon name="grid" size={15} className="text-ink-2" />
                                <span className="truncate">Dashboard {ev.name}</span>
                              </span>
                              <Badge warna="gold" dot={false} className="px-2 py-0.5 text-[10px]">{labelPeran}</Badge>
                            </Link>
                          )
                        })}

                        {!isSuperadmin && (
                          <Link
                            href="/pengajuan"
                            className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-2"
                          >
                            <span className="flex items-center gap-2.5">
                              <Icon name="file" size={15} className="text-ink-2" />
                              <span>Pengajuan Saya</span>
                            </span>
                            <Badge warna="tersedia" dot={false} className="px-2 py-0.5 text-[10px]">Tenant</Badge>
                          </Link>
                        )}
                      </div>

                      <div className="border-t border-line px-2 py-1.5">
                        <Link
                          href="/profil"
                          className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-ink-2 hover:bg-surface-2 hover:text-ink"
                        >
                          <Icon name="settings" size={15} />
                          <span>Pengaturan akun</span>
                        </Link>
                        <button
                          type="button"
                          onClick={keluar}
                          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-ink-2 hover:bg-danger-soft hover:text-danger-ink"
                        >
                          <Icon name="logout" size={15} />
                          <span>Keluar</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`cb-page-in flex-1 pb-24 min-[54rem]:pb-12 ${
          tanpaPadding ? '' : `mx-auto w-full ${lebar} px-4 py-8 sm:px-6 lg:px-8`
        }`}
      >
        {children}
      </main>

      {/* Footer Desktop */}
      {!sembunyikanFooter && (
        <footer className="border-t border-line bg-bg pb-20 min-[54rem]:pb-0">
          <div className="mx-auto flex max-w-[1280px] flex-col items-center justify-between gap-4 px-4 py-7 text-xs text-muted sm:flex-row sm:px-6 lg:px-8">
            <p>© 2027 CampusBooth · Sistem penyewaan booth acara kampus</p>
            <div className="flex flex-wrap items-center gap-5">
              <Link href="/acara" className="cb-link-underline transition-colors hover:text-ink">Acara</Link>
              <Link href="/verifikasi" className="cb-link-underline transition-colors hover:text-ink">Cek surat</Link>
              <Link href="/#bantuan" className="cb-link-underline transition-colors hover:text-ink">Bantuan</Link>
              {!user && <Link href="/masuk" className="cb-link-underline transition-colors hover:text-ink">Masuk</Link>}
            </div>
          </div>
        </footer>
      )}

      {/* Mobile Fixed 4-Tab Bar (Figma M03, M04, M08 · < 864px, tepat sebelum menu atas tidak muat satu baris) */}
      <nav
        aria-label="Navigasi bawah"
        className="fixed right-0 bottom-0 left-0 z-40 border-t border-line bg-[#131312]/95 px-2 py-2 backdrop-blur min-[54rem]:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
          {[
            { href: '/', label: 'Beranda', icon: 'home', aktif: router.pathname === '/' },
            { href: '/acara', label: 'Denah', icon: 'map', aktif: router.pathname.startsWith('/acara') },
            punyaPeranPengelola
              ? {
                  href: isSuperadmin ? '/superadmin/akun' : '/ketua',
                  label: isSuperadmin ? 'Admin' : 'Dashboard',
                  icon: 'grid',
                  aktif: router.pathname.startsWith('/ketua') || router.pathname.startsWith('/superadmin'),
                }
              : {
                  href: user ? '/pengajuan' : '/masuk?next=%2Fpengajuan',
                  label: 'Pengajuan',
                  icon: 'file',
                  aktif: router.pathname.startsWith('/pengajuan'),
                },
            { href: user ? '/notifikasi' : '/masuk?next=%2Fnotifikasi', label: 'Notifikasi', icon: 'bell', aktif: router.pathname.startsWith('/notifikasi'), badge: belumDibaca },
          ].map((tab) => (
            <Link
              key={tab.label}
              href={tab.href}
              className="cb-press flex flex-col items-center justify-center gap-1 py-0.5 text-center"
            >
              <span
                className={`relative flex h-8 w-14 items-center justify-center rounded-full transition-all duration-300 ease-out ${
                  tab.aktif ? 'bg-primary-soft text-primary' : 'text-muted'
                }`}
              >
                <Icon name={tab.icon} size={18} />
                {tab.badge > 0 && (
                  <span className="absolute -top-0.5 right-2 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
                    {tab.badge > 9 ? '9+' : tab.badge}
                  </span>
                )}
              </span>
              <span className={`text-[11px] font-medium whitespace-nowrap ${tab.aktif ? 'text-primary' : 'text-muted'}`}>
                {tab.label}
              </span>
            </Link>
          ))}
        </div>
      </nav>
    </div>
  )
}

// ---------------- Auth Split-Screen Shell (D02, D13, D27, M10) ----------------

const CONTOH_PETAK_BOOTH = [
  'bg-tersedia', 'bg-primary', 'bg-dipesan', 'bg-[#22201D]', 'bg-tersedia', 'bg-primary',
  'bg-dipesan', 'bg-[#22201D]', 'bg-tersedia', 'bg-primary', 'bg-dipesan', 'bg-[#22201D]',
  'bg-tersedia', 'bg-primary', 'bg-dipesan', 'bg-[#22201D]', 'bg-tersedia', 'bg-primary',
]

export function AuthShell({
  title,
  subtitle,
  eyebrow,
  activeTab, // 'masuk' | 'daftar' | null
  variant = 'login', // 'login' | 'register'
  nextQuery = '',
  children,
}) {
  const qs = nextQuery ? `?next=${encodeURIComponent(nextQuery)}` : ''
  return (
    <div className="min-h-screen bg-bg text-ink">
      <Head>
        <title>{title ? `${title} · CampusBooth` : 'CampusBooth'}</title>
      </Head>

      <div className="grid min-h-screen md:grid-cols-12">
        {/* Panel Kiri Editorial (Tablet/Desktop >= 768px) */}
        <aside className="hidden flex-col justify-between border-r border-line bg-[#0F0F0E] p-8 lg:p-12 xl:p-16 md:flex md:col-span-5">
          <div>
            <Link href="/" className="inline-block">
              <Logo />
            </Link>
          </div>

          {variant === 'register' ? (
            <div className="my-10 space-y-6">
              {/* Baris titik champagne seperti D13 */}
              <div className="flex items-center gap-3" aria-hidden="true">
                {Array.from({ length: 11 }).map((_, i) => (
                  <span
                    key={i}
                    className={`rounded-full bg-primary ${i % 2 === 0 ? 'h-2 w-2 opacity-95' : 'h-1.5 w-1.5 opacity-60'}`}
                  />
                ))}
              </div>
              <h2 className="font-display text-4xl leading-[1.12] font-extrabold text-ink">
                Satu akun untuk semua bazar di kampus.
              </h2>
              <ul className="space-y-3 text-sm text-ink-2">
                {[
                  'Lihat denah dan pilih booth sendiri',
                  'Pantau status pengajuan sampai surat konfirmasi',
                  'Atur tampilan booth setelah lunas',
                ].map((butir) => (
                  <li key={butir} className="flex items-center gap-3">
                    <span className="text-primary"><Icon name="check" size={16} /></span>
                    <span>{butir}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="my-10 space-y-5">
              <h2 className="font-display text-4xl leading-[1.12] font-extrabold text-ink">
                Satu akun untuk tenant, panitia, dan Ketua Acara
              </h2>
              <p className="max-w-md text-sm leading-relaxed text-ink-2">
                Tenant mendaftar sendiri. Akses panitia dan Ketua diberikan per acara oleh Ketua atau Superadmin setelah kamu punya akun.
              </p>
              <div className="grid max-w-sm grid-cols-6 gap-2.5 pt-2" aria-hidden="true">
                {CONTOH_PETAK_BOOTH.map((warna, idx) => (
                  <span key={idx} className={`h-9 rounded-lg ${warna}`} />
                ))}
              </div>
            </div>
          )}

          {variant === 'register' ? (
            <div className="rounded-2xl border border-line bg-surface/80 p-5 text-sm leading-relaxed text-ink-2">
              <p>
                Panitia atau Ketua? Buat akun dengan email yang akan didaftarkan Ketua atau Superadmin. Peranmu muncul otomatis setelah ditambahkan.
              </p>
              <p className="mt-2 text-xs text-muted">Satu email, satu akun</p>
            </div>
          ) : (
            <p className="text-xs text-muted">Satu akun terhubung otomatis ke seluruh peran acaramu.</p>
          )}
        </aside>

        {/* Panel Kanan Form (Desktop + Mobile M10) */}
        <section className="flex flex-col justify-center px-5 py-10 sm:px-10 md:col-span-7 lg:px-16">
          <div className="mx-auto w-full max-w-md">
            {/* Logo mobile */}
            <div className="mb-8 md:hidden">
              <Link href="/" className="inline-block">
                <Logo />
              </Link>
            </div>

            {eyebrow && (
              <p className="mb-2 text-[11px] font-semibold tracking-[0.22em] text-primary uppercase">{eyebrow}</p>
            )}
            <h1 className="font-display text-3xl font-extrabold text-ink sm:text-4xl">{title}</h1>
            {subtitle && <p className="mt-2 text-sm leading-relaxed text-ink-2">{subtitle}</p>}

            {activeTab && (
              <div className="mt-6 grid grid-cols-2 rounded-2xl border border-line bg-[#161513] p-1">
                <Link
                  href={`/masuk${qs}`}
                  className={`cb-press rounded-xl py-2.5 text-center text-sm font-semibold ${
                    activeTab === 'masuk'
                      ? 'bg-primary text-[#131312] md:bg-surface md:text-ink'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  Masuk
                </Link>
                <Link
                  href={`/daftar${qs}`}
                  className={`cb-press rounded-xl py-2.5 text-center text-sm font-semibold ${
                    activeTab === 'daftar'
                      ? 'bg-primary text-[#131312] md:bg-surface md:text-ink'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  Buat akun
                </Link>
              </div>
            )}

            <div className="mt-6">{children}</div>
          </div>
        </section>
      </div>
    </div>
  )
}
