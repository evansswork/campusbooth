// Komponen UI dasar CampusBooth · Tema A1 Noir & Champagne (Figma 01 · Design System & G01).
import Link from 'next/link'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

// useLayoutEffect memicu peringatan saat SSR; pakai useEffect di server.
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

// ---------------- Animasi: Reveal saat di-scroll ----------------

export function Reveal({ as: Tag = 'div', delay = 0, className = '', style, children, ...props }) {
  const ref = useRef(null)
  const [tampil, setTampil] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      const raf = requestAnimationFrame(() => setTampil(true))
      return () => cancelAnimationFrame(raf)
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setTampil(true)
          io.disconnect()
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <Tag
      ref={ref}
      className={`cb-reveal ${tampil ? 'is-visible' : ''} ${className}`}
      style={{ ...style, '--reveal-delay': `${delay}ms` }}
      {...props}
    >
      {children}
    </Tag>
  )
}

// ---------------- Animasi: angka menghitung naik ----------------

export function useCountUp(target, durasi = 1200) {
  const [nilai, setNilai] = useState(0)
  useEffect(() => {
    const akhir = Number(target) || 0
    const tanpaGerak = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let raf
    const mulai = performance.now()
    const langkah = (t) => {
      const p = tanpaGerak ? 1 : Math.min(1, (t - mulai) / durasi)
      const eased = 1 - Math.pow(1 - p, 4)
      setNilai(Math.round(akhir * eased))
      if (p < 1) raf = requestAnimationFrame(langkah)
    }
    raf = requestAnimationFrame(langkah)
    return () => cancelAnimationFrame(raf)
  }, [target, durasi])
  return nilai
}

// ---------------- Segmented Tabs dengan indikator meluncur ----------------

export function SegmentedTabs({ tabs, value, onChange, className = '', size = 'sm' }) {
  const tombolRef = useRef({})
  const [indikator, setIndikator] = useState({ left: 0, width: 0, siap: false })
  const kunciTabs = tabs.map((t) => `${t.id}:${t.label}`).join('|')

  useIsoLayoutEffect(() => {
    function ukur() {
      const el = tombolRef.current[value]
      if (!el) return
      setIndikator({
        left: el.offsetLeft,
        width: el.offsetWidth,
        siap: true,
      })
    }
    ukur()
    let aktif = true
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (aktif) ukur()
      })
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(ukur) : null
    Object.values(tombolRef.current).forEach((el) => el && ro?.observe(el))
    window.addEventListener('resize', ukur)
    return () => {
      aktif = false
      ro?.disconnect()
      window.removeEventListener('resize', ukur)
    }
  }, [value, kunciTabs])

  const pad = size === 'md' ? 'px-5 py-2 text-sm' : 'px-4 py-1.5 text-xs'

  return (
    <div
      role="tablist"
      className={`relative inline-flex max-w-full shrink-0 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-full bg-primary shadow-[0_4px_16px_rgba(229,213,188,0.25)]"
        style={{
          width: indikator.width,
          transform: `translateX(${indikator.left}px)`,
          opacity: indikator.siap ? 1 : 0,
          transition: indikator.siap
            ? 'transform 380ms cubic-bezier(0.22,1,0.36,1), width 380ms cubic-bezier(0.22,1,0.36,1), opacity 200ms'
            : 'none',
        }}
      />
      {tabs.map((t) => {
        const aktif = value === t.id
        return (
          <button
            key={t.id}
            ref={(el) => { tombolRef.current[t.id] = el }}
            type="button"
            role="tab"
            aria-selected={aktif}
            onClick={() => onChange(t.id)}
            className={`relative z-10 shrink-0 cursor-pointer rounded-full font-semibold whitespace-nowrap transition-colors duration-200 select-none ${pad} ${
              aktif ? 'text-[#131312]' : 'text-ink-2 hover:text-ink'
            } ${!indikator.siap && aktif ? 'bg-primary' : ''}`}
          >
            {t.label}
          </button>
        )
      })}
    </div>
  )
}

// ---------------- Logo & Ikon ----------------

export function LogoMark({ size = 24, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect x="2.5" y="2.5" width="8" height="8" rx="2.4" stroke="#E5D5BC" strokeWidth="1.8" />
      <rect x="13.5" y="1.75" width="8.75" height="8.75" rx="2.6" fill="#E5D5BC" />
      <rect x="2.5" y="13.5" width="8" height="8" rx="2.4" stroke="#E5D5BC" strokeWidth="1.8" />
      <rect x="13.5" y="13.5" width="8" height="8" rx="2.4" stroke="#E5D5BC" strokeWidth="1.8" />
    </svg>
  )
}

// `ringkas`: mengecil di layar mobile, dipakai di header yang tempatnya sempit.
export function Logo({ markOnly = false, size = 24, ringkas = false, className = '' }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap select-none ${ringkas ? 'gap-1.5 sm:gap-2.5' : 'gap-2.5'} ${className}`}>
      <LogoMark size={size} className={ringkas ? 'h-[18px] w-[18px] sm:h-6 sm:w-6' : ''} />
      {!markOnly && (
        <span className={`font-display text-ink uppercase ${ringkas ? 'text-[11px] tracking-[0.04em] sm:text-[15px] sm:tracking-[0.14em]' : 'text-[15px] tracking-[0.14em]'}`}>
          <span className="font-medium">CAMPUS</span>
          <span className="font-extrabold">BOOTH</span>
        </span>
      )}
    </span>
  )
}

export function Icon({ name, size = 18, className = '' }) {
  const p = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.9',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
    className: `shrink-0 ${className}`,
  }
  switch (name) {
    case 'grid':
      return <svg {...p}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
    case 'map':
      return <svg {...p}><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" /><line x1="9" y1="3" x2="9" y2="18" /><line x1="15" y1="6" x2="15" y2="21" /></svg>
    case 'file':
      return <svg {...p}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="13" y2="17" /></svg>
    case 'card':
      return <svg {...p}><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></svg>
    case 'users':
      return <svg {...p}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
    case 'calendar':
      return <svg {...p}><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
    case 'pin':
      return <svg {...p}><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
    case 'check':
      return <svg {...p}><polyline points="20 6 9 17 4 12" /></svg>
    case 'upload':
      return <svg {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>
    case 'download':
      return <svg {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
    case 'star':
      return <svg {...p}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>
    case 'search':
      return <svg {...p}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
    case 'bell':
      return <svg {...p}><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
    case 'clock':
      return <svg {...p}><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
    case 'mail':
      return <svg {...p}><rect x="2" y="4" width="20" height="16" rx="2" /><polyline points="22,6 12,13 2,6" /></svg>
    case 'plus':
      return <svg {...p}><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
    case 'minus':
      return <svg {...p}><line x1="5" y1="12" x2="19" y2="12" /></svg>
    case 'x':
      return <svg {...p}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
    case 'alert':
      return <svg {...p}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
    case 'palette':
      return <svg {...p}><circle cx="13.5" cy="6.5" r=".5" fill="currentColor" /><circle cx="17.5" cy="10.5" r=".5" fill="currentColor" /><circle cx="8.5" cy="7.5" r=".5" fill="currentColor" /><circle cx="6.5" cy="12.5" r=".5" fill="currentColor" /><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.68-.75 1.68-1.68 0-.43-.17-.83-.44-1.13-.27-.29-.43-.68-.43-1.12 0-.93.75-1.68 1.68-1.68H16.5c3.04 0 5.5-2.46 5.5-5.5C22 5.95 17.5 2 12 2z" /></svg>
    case 'home':
      return <svg {...p}><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>
    case 'chevron':
      return <svg {...p}><polyline points="9 18 15 12 9 6" /></svg>
    case 'chevron-down':
      return <svg {...p}><polyline points="6 9 12 15 18 9" /></svg>
    case 'back':
      return <svg {...p}><line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" /></svg>
    case 'eye':
      return <svg {...p}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
    case 'logout':
      return <svg {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
    case 'chat':
      return <svg {...p}><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" /></svg>
    case 'clipboard':
      return <svg {...p}><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
    case 'image':
      return <svg {...p}><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" /></svg>
    case 'box':
      return <svg {...p}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" /></svg>
    case 'tent':
      return <svg {...p}><path d="M3 20h18L12 4 3 20z" /><path d="M12 12l4 8H8l4-8z" /></svg>
    case 'settings':
      return <svg {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
    case 'shield':
      return <svg {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><polyline points="9 12 11 14 15 10" /></svg>
    default:
      return null
  }
}

// ---------------- Eyebrow Header ----------------

export function Eyebrow({ children, className = '' }) {
  return (
    <div className={`inline-flex items-center gap-3 text-[11px] font-semibold tracking-[0.22em] text-primary uppercase ${className}`}>
      <span>{children}</span>
      <span className="h-[1px] w-7 bg-primary/55" aria-hidden="true" />
    </div>
  )
}

// ---------------- Badge Status (14+ varian, titik + teks) ----------------

const WARNA_BADGE = {
  tersedia: { pill: 'bg-tersedia-soft text-tersedia-ink border-tersedia/25', dot: 'bg-tersedia' },
  ok: { pill: 'bg-tersedia-soft text-tersedia-ink border-tersedia/25', dot: 'bg-tersedia' },
  dipesan: { pill: 'bg-dipesan-soft text-dipesan-ink border-dipesan/25', dot: 'bg-dipesan' },
  warn: { pill: 'bg-dipesan-soft text-dipesan-ink border-dipesan/25', dot: 'bg-dipesan' },
  terisi: { pill: 'bg-terisi-soft text-terisi-ink border-line', dot: 'bg-terisi' },
  netral: { pill: 'bg-terisi-soft text-terisi-ink border-line', dot: 'bg-terisi' },
  danger: { pill: 'bg-danger-soft text-danger-ink border-danger/30', dot: 'bg-danger' },
  bad: { pill: 'bg-danger-soft text-danger-ink border-danger/30', dot: 'bg-danger' },
  info: { pill: 'bg-info-soft text-info-ink border-info/25', dot: 'bg-info' },
  gold: { pill: 'bg-primary-soft text-primary border-primary/30', dot: 'bg-primary' },
}

export function Badge({ warna = 'terisi', dot = true, className = '', children }) {
  const w = WARNA_BADGE[warna] || WARNA_BADGE.terisi
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${w.pill} ${className}`}>
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${w.dot}`} aria-hidden="true" />}
      {children}
    </span>
  )
}

export function StatusBadge({ peta, status, pendek = false, className = '' }) {
  const s = peta?.[status] || { label: status, warna: 'terisi' }
  return (
    <Badge warna={s.warna} className={className}>
      {pendek && s.pendek ? s.pendek : s.label}
    </Badge>
  )
}

// ---------------- Booth Tile 2D (Petak Kode Booth) ----------------

export function BoothChip({ code, ukuran, status = 'available', selected = false, className = '' }) {
  const gaya = selected
    ? 'border-2 border-primary bg-primary-soft text-ink shadow-[0_0_18px_rgba(229,213,188,0.22)]'
    : status === 'available'
      ? 'border border-tersedia bg-tersedia-soft text-tersedia-ink'
      : status === 'booked'
        ? 'border border-dashed border-dipesan bg-dipesan-soft text-dipesan-ink'
        : 'border border-terisi/70 bg-surface text-ink-2'
  return (
    <div className={`inline-flex h-14 w-16 shrink-0 flex-col items-center justify-center rounded-xl text-center ${gaya} ${className}`}>
      <span className="font-display text-sm font-bold leading-tight">{code}</span>
      {ukuran && <span className="mt-0.5 text-[11px] opacity-80">{ukuran}</span>}
    </div>
  )
}

// ---------------- Buttons ----------------

const VARIAN_TOMBOL = {
  primary:
    'bg-primary text-[#131312] hover:bg-primary-hover hover:shadow-[0_8px_24px_-6px_rgba(229,213,188,0.45)] active:bg-[#c5ac84] disabled:bg-surface-2 disabled:text-muted disabled:shadow-none disabled:ring-1 disabled:ring-line disabled:ring-inset',
  gold:
    'bg-gradient-to-br from-[#F1E6D2] to-[#C9A97A] text-[#131312] hover:brightness-105 hover:shadow-[0_8px_24px_-6px_rgba(201,169,122,0.5)] active:brightness-95 disabled:bg-none disabled:bg-surface-2 disabled:text-muted disabled:shadow-none',
  secondary:
    'bg-surface text-ink border border-line hover:border-primary/45 hover:bg-surface-2 hover:shadow-[0_6px_20px_-8px_rgba(0,0,0,0.6)] disabled:text-muted disabled:opacity-60',
  ghost:
    'bg-transparent text-ink-2 hover:bg-surface hover:text-ink disabled:text-muted',
  danger:
    'bg-danger-soft text-danger-ink border border-danger/35 hover:bg-danger/25 disabled:opacity-50',
  dangerSolid:
    'bg-danger text-white hover:brightness-95 disabled:opacity-50',
  success:
    'bg-tersedia text-[#131312] hover:brightness-95 disabled:opacity-50',
}

const UKURAN_TOMBOL = {
  sm: 'h-9 px-3.5 text-xs rounded-xl',
  md: 'h-11 px-5 text-sm rounded-xl',
  lg: 'h-12 px-6 text-sm rounded-xl',
  pill: 'h-10 px-5 text-sm rounded-full',
}

const KATEGORI_UKURAN = [
  { uji: /^h-/, nama: 'h' },
  { uji: /^px-/, nama: 'px' },
  { uji: /^text-(xs|sm|base|lg|xl|\[)/, nama: 'text' },
  { uji: /^rounded(-|$)/, nama: 'rounded' },
]

function gabungUkuran(dasar, extra) {
  const tokenExtra = extra.split(/\s+/).filter(Boolean)
  const ditimpa = new Set(
    KATEGORI_UKURAN.filter((k) => tokenExtra.some((t) => k.uji.test(t))).map((k) => k.nama)
  )
  if (ditimpa.size === 0) return dasar
  return dasar
    .split(' ')
    .filter((t) => !KATEGORI_UKURAN.some((k) => ditimpa.has(k.nama) && k.uji.test(t)))
    .join(' ')
}

export const kelasTombol = (varian = 'primary', size = 'md', extra = '') =>
  `cb-btn inline-flex items-center justify-center gap-2 font-semibold cursor-pointer disabled:cursor-not-allowed select-none ${VARIAN_TOMBOL[varian] || VARIAN_TOMBOL.primary} ${gabungUkuran(UKURAN_TOMBOL[size] || UKURAN_TOMBOL.md, extra)} ${extra}`

function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function Button({ varian = 'primary', variant, size = 'md', className = '', loading, children, disabled, ...props }) {
  const v = variant || varian
  return (
    <button className={kelasTombol(v, size, className)} disabled={disabled || loading} {...props}>
      {loading ? (
        <>
          <Spinner />
          <span>Memproses…</span>
        </>
      ) : (
        children
      )}
    </button>
  )
}

export function ButtonLink({ varian = 'primary', variant, size = 'md', className = '', href, children, ...props }) {
  const v = variant || varian
  return (
    <Link href={href} className={kelasTombol(v, size, className)} {...props}>
      {children}
    </Link>
  )
}

// ---------------- Inputs & Fields ----------------

export function Field({ label, hint, error, right, children, className = '' }) {
  const id = useId()
  return (
    <div className={`space-y-1.5 ${className}`}>
      {(label || right) && (
        <div className="flex items-center justify-between gap-2">
          {label && <label className="block text-sm font-medium text-ink">{label}</label>}
          {right}
        </div>
      )}
      {children}
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>}
      {error && <p id={`${id}-err`} className="text-xs text-danger-ink">{error}</p>}
    </div>
  )
}

const kelasInputDasar =
  'block w-full rounded-xl border bg-[#171614] px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/80 outline-none transition focus:border-primary disabled:cursor-not-allowed disabled:opacity-60'

export function Input({ error, className = '', ...props }) {
  return (
    <input
      aria-invalid={error ? 'true' : undefined}
      className={`${kelasInputDasar} ${error ? 'border-danger focus:border-danger' : 'border-line'} ${className}`}
      {...props}
    />
  )
}

export function Textarea({ error, className = '', rows = 4, ...props }) {
  return (
    <textarea
      rows={rows}
      aria-invalid={error ? 'true' : undefined}
      className={`${kelasInputDasar} ${error ? 'border-danger focus:border-danger' : 'border-line'} ${className}`}
      {...props}
    />
  )
}

export function Select({ error, className = '', children, ...props }) {
  return (
    <select
      aria-invalid={error ? 'true' : undefined}
      className={`${kelasInputDasar} ${error ? 'border-danger focus:border-danger' : 'border-line'} ${className}`}
      {...props}
    >
      {children}
    </select>
  )
}

// ---------------- Callout / Alert (G01 · Galeri kondisi & pesan) ----------------

const WARNA_ALERT = {
  bad: { box: 'bg-danger-soft/90 text-danger-ink border-danger/35', icon: 'alert' },
  danger: { box: 'bg-danger-soft/90 text-danger-ink border-danger/35', icon: 'alert' },
  bahaya: { box: 'bg-danger-soft/90 text-danger-ink border-danger/35', icon: 'alert' },
  ok: { box: 'bg-tersedia-soft/95 text-tersedia-ink border-tersedia/30', icon: 'check' },
  berhasil: { box: 'bg-tersedia-soft/95 text-tersedia-ink border-tersedia/30', icon: 'check' },
  warn: { box: 'bg-dipesan-soft/95 text-dipesan-ink border-dipesan/30', icon: 'clock' },
  peringatan: { box: 'bg-dipesan-soft/95 text-dipesan-ink border-dipesan/30', icon: 'clock' },
  info: { box: 'bg-info-soft/95 text-info-ink border-info/30', icon: 'clock' },
}

export function Alert({ warna = 'bad', tone, judul, title, icon, className = '', children }) {
  const t = tone || warna
  const h = judul || title
  if (!children && !h) return null
  const cfg = WARNA_ALERT[t] || WARNA_ALERT.bad
  return (
    <div className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm ${cfg.box} ${className}`} role="alert">
      <span className="mt-0.5 shrink-0">
        <Icon name={icon || cfg.icon} size={18} />
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        {h && <p className="font-semibold leading-snug">{h}</p>}
        {children && <div className="text-[13px] leading-relaxed opacity-90">{children}</div>}
      </div>
    </div>
  )
}

export const Callout = Alert

// ---------------- Card ----------------

export function Card({ className = '', highlight = false, children, ...props }) {
  return (
    <div
      className={`rounded-2xl border bg-surface p-6 ${highlight ? 'border-primary/45 shadow-[0_0_32px_rgba(229,213,188,0.06)]' : 'border-line'} ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}

// ---------------- Confirm Dialog (D11 · Tarik pengajuan) ----------------

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  destructive = false,
  loading = false,
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div
      className="cb-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cb-dialog-title"
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div className="cb-zoom-in w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl">
        <div className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-full ${destructive ? 'bg-danger-soft text-danger-ink' : 'bg-primary-soft text-primary'}`}>
          <Icon name="alert" size={20} />
        </div>
        <h2 id="cb-dialog-title" className="font-display text-xl font-bold text-ink">{title}</h2>
        {description && <p className="mt-2 text-sm leading-relaxed text-ink-2">{description}</p>}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button type="button" varian="secondary" onClick={onClose} disabled={loading}>{cancelLabel}</Button>
          <Button type="button" varian={destructive ? 'dangerSolid' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ---------------- Toast (D18) ----------------

export function Toast({ open, onClose, title, description, tone = 'warn' }) {
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => onClose?.(), 5000)
    return () => clearTimeout(t)
  }, [open, onClose])

  if (!open) return null
  const dot = tone === 'ok' ? 'bg-tersedia' : tone === 'bad' ? 'bg-danger' : 'bg-dipesan'
  const border = tone === 'ok' ? 'border-tersedia/35' : tone === 'bad' ? 'border-danger/40' : 'border-dipesan/45'
  return (
    <div className="pointer-events-none fixed top-20 left-1/2 z-50 w-full max-w-sm -translate-x-1/2 px-4">
      <div className={`toast-in pointer-events-auto flex items-center gap-3 rounded-2xl border bg-surface/95 px-4 py-3 shadow-2xl backdrop-blur ${border}`}>
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{title}</p>
          {description && <p className="text-xs text-muted">{description}</p>}
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Tutup pesan" className="cb-press rounded-lg p-1 text-muted hover:text-ink">
            <Icon name="x" size={15} />
          </button>
        )}
      </div>
    </div>
  )
}

// ---------------- Empty State (D16) ----------------

export function EmptyState({ eyebrow, title, description, actions, children }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-14 text-center">
      <div className="mb-6 grid grid-cols-2 gap-2.5" aria-hidden="true">
        <span className="h-10 w-10 rounded-xl border-2 border-terisi/50" />
        <span className="grid h-10 w-10 place-items-center rounded-xl border-2 border-dashed border-primary text-lg font-semibold text-primary">+</span>
        <span className="h-10 w-10 rounded-xl border-2 border-terisi/50" />
        <span className="h-10 w-10 rounded-xl border-2 border-terisi/50" />
      </div>
      {eyebrow && <p className="text-[11px] font-semibold tracking-[0.22em] text-primary uppercase">{eyebrow}</p>}
      <h2 className="mt-2 font-display text-2xl font-bold text-ink sm:text-3xl">{title}</h2>
      {description && <p className="mt-2.5 text-sm leading-relaxed text-ink-2">{description}</p>}
      {actions && <div className="mt-6 flex flex-wrap justify-center gap-3">{actions}</div>}
      {children}
    </div>
  )
}

// ---------------- Stepper / Progress Tracker (D05, D09, D11) ----------------

export function StepTracker({ steps, currentIndex }) {
  return (
    <>
      {/* Desktop horizontal */}
      <ol className="hidden items-center gap-2 sm:flex">
        {steps.map((step, i) => {
          const done = i < currentIndex
          const active = i === currentIndex
          return (
            <li key={step.label} className="flex flex-1 items-center gap-2 last:flex-none">
              <div className="flex items-center gap-2">
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                    done
                      ? 'bg-tersedia text-[#131312]'
                      : active
                        ? 'bg-primary text-[#131312]'
                        : 'bg-surface-2 text-muted border border-line'
                  }`}
                >
                  {done ? <Icon name="check" size={13} /> : i + 1}
                </span>
                <span className={`text-xs font-medium whitespace-nowrap ${done || active ? 'text-ink' : 'text-muted'}`}>
                  {step.label}
                </span>
              </div>
              {i < steps.length - 1 && (
                <div className={`h-[1.5px] flex-1 ${done ? 'bg-tersedia/75' : 'bg-line'}`} />
              )}
            </li>
          )
        })}
      </ol>
      {/* Mobile vertical (M03) */}
      <ol className="space-y-2.5 sm:hidden">
        {steps.map((step, i) => {
          const done = i < currentIndex
          const active = i === currentIndex
          return (
            <li key={step.label} className="flex items-center gap-3">
              <span
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                  done
                    ? 'bg-tersedia text-[#131312]'
                    : active
                      ? 'bg-primary text-[#131312]'
                      : 'bg-surface-2 text-muted border border-line'
                }`}
              >
                {done ? <Icon name="check" size={13} /> : ''}
              </span>
              <span className={`text-sm ${done || active ? 'font-semibold text-ink' : 'text-muted'}`}>
                {step.label}
                {step.meta ? <span className="font-normal text-ink-2"> · {step.meta}</span> : null}
              </span>
            </li>
          )
        })}
      </ol>
    </>
  )
}
