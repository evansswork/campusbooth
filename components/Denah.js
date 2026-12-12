// Denah interaktif 2D & 3D Isometrik CampusBooth (Figma D03, D10, D17, D18, M01, M05).
// Posisi booth memakai x_pct, y_pct, w_pct, h_pct terhadap gambar denah + aspect-ratio: map_width_px / map_height_px.
// Realtime berlangganan tabel booths, applications, booth_designs, events.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/component'
import { BUCKET, linkPublik } from '@/lib/storage'
import { STATUS_BOOTH } from '@/lib/label'
import { rupiah } from '@/lib/format'
import { Icon } from '@/components/ui'

// Gaya petak booth 2D sesuai Figma 01 · Design System:
// Tersedia: garis utuh #9FD8C0 + latar #1B2A24
// Dipesan: garis putus-putus #D98FA3 + latar #2E1F24
// Terisi / Ditutup: garis redup #6F6A62 + latar #1C1B19
// Dipilih: garis #E5D5BC + pendar champagne
const GAYA_BOOTH_2D = {
  available: 'border-solid border-tersedia bg-tersedia-soft/92 text-tersedia-ink hover:bg-tersedia-soft hover:scale-[1.03]',
  booked: 'border-dashed border-dipesan bg-dipesan-soft/92 text-dipesan-ink hover:brightness-110',
  filled: 'border-solid border-terisi/70 bg-surface/92 text-ink-2 hover:border-terisi',
  closed: 'border-dashed border-terisi/45 bg-bg/85 text-muted opacity-75',
}

export function formatUkuranBooth(b) {
  if (b?.width_m != null && b?.length_m != null) {
    const w = Number(b.width_m)
    const l = Number(b.length_m)
    const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '').replace('.', ','))
    return `${fmt(w)}×${fmt(l)} m`
  }
  return '3×3 m'
}

export function posisiDeskriptif(b, semua = []) {
  if (!b) return ''
  const baris = String(b.code || '').replace(/[0-9]/g, '') || 'Utama'
  const dekatPanggung = Number(b.y_pct ?? 50) < 35 || (b.facilities || []).some((f) => String(f).toLowerCase().includes('panggung'))
  const nomor = parseInt(String(b.code || '').replace(/\D/g, ''), 10)
  const tetangga = []
  if (!Number.isNaN(nomor)) {
    const kiri = semua.find((x) => x.code === `${baris}${nomor - 1}`)
    const kanan = semua.find((x) => x.code === `${baris}${nomor + 1}`)
    if (kiri) tetangga.push(kiri)
    if (kanan) tetangga.push(kanan)
  }
  return {
    ringkas: `Baris ${baris}${dekatPanggung ? ', dekat panggung' : ', area pengunjung'}`,
    tetangga,
  }
}

// Ambil booth + dengarkan perubahan realtime. Memanggil onPerubahan(lama, baru) agar D18 toast muncul jika booth dipilih baru diambil.
export function useBooths(eventId, awal = [], onPerubahan) {
  const [state, setState] = useState({ eventId, data: awal })
  const [memuat, setMemuat] = useState(false)
  const prevRef = useRef(awal)
  const cbRef = useRef(onPerubahan)

  const booths = state.eventId === eventId ? state.data : awal

  useEffect(() => {
    cbRef.current = onPerubahan
  }, [onPerubahan])

  useEffect(() => {
    prevRef.current = awal
  }, [eventId, awal])

  const muat = useCallback(async () => {
    if (!eventId) return
    const { data } = await createClient()
      .from('public_booth_status')
      .select('*')
      .eq('event_id', eventId)
      .order('code')
    if (data) {
      if (cbRef.current) cbRef.current(prevRef.current, data)
      prevRef.current = data
      setState({ eventId, data })
    }
  }, [eventId])

  useEffect(() => {
    if (!eventId) return
    const supabase = createClient()
    const filter = `event_id=eq.${eventId}`
    const ch = supabase
      .channel(`denah-${eventId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'booths', filter }, muat)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'applications', filter }, muat)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'booth_designs' }, muat)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `id=eq.${eventId}` }, muat)
      .subscribe()
    const t = setInterval(muat, 30000)
    return () => {
      clearInterval(t)
      supabase.removeChannel(ch)
    }
  }, [eventId, muat])

  return [booths, muat, memuat, setMemuat]
}

export function Legenda() {
  const daftar = [
    { key: 'available', label: STATUS_BOOTH.available.label, dot: 'bg-tersedia border-tersedia' },
    { key: 'booked', label: STATUS_BOOTH.booked.label, dot: 'bg-dipesan border-dipesan border-dashed' },
    { key: 'filled', label: STATUS_BOOTH.filled.label, dot: 'bg-terisi border-terisi' },
    { key: 'closed', label: STATUS_BOOTH.closed.label, dot: 'bg-surface-2 border-terisi/50' },
  ]
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-ink-2">
      {daftar.map((d) => (
        <span key={d.key} className="inline-flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full border ${d.dot}`} />
          <span>{d.label}</span>
        </span>
      ))}
    </div>
  )
}

// Skeleton shimmer saat memuat denah (D17)
export function DenahSkeleton() {
  return (
    <div className="rounded-2xl border border-line bg-[#161513] p-5">
      <div className="skeleton mb-4 h-7 w-48 rounded-xl" />
      <div className="skeleton mb-5 h-10 w-full rounded-xl" />
      <div className="grid grid-cols-4 gap-3 sm:grid-cols-6 md:grid-cols-8">
        {Array.from({ length: 16 }).map((_, i) => (
          <div key={i} className="skeleton h-14 rounded-xl" />
        ))}
      </div>
      <div className="mt-5 flex items-center gap-2.5 text-xs text-muted">
        <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-muted border-t-primary" />
        <span>Memuat denah dan status booth terbaru…</span>
      </div>
    </div>
  )
}

// Denah 2D Interaktif (D03, M01, M05)
export default function Denah({
  acara,
  booths = [],
  dipilih,
  onPilih,
  cocokSet = null, // Set booth_id hasil filter (null = semua cocok)
  tampilkanZoom = true,
}) {
  const supabase = useMemo(() => createClient(), [])
  const [zoom, setZoom] = useState(1)
  const btnRefs = useRef({})

  const src = acara?.map_image_path ? linkPublik(supabase, BUCKET.DENAH, acara.map_image_path) : null
  const rasio =
    acara?.map_width_px && acara?.map_height_px
      ? `${acara.map_width_px} / ${acara.map_height_px}`
      : '16 / 10'

  // Navigasi panah keyboard antar booth (sesuai Figma 06 · Handoff ke kode)
  function pindahPanah(e, index) {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
    e.preventDefault()
    const total = booths.length
    if (!total) return
    let target = index
    if (e.key === 'ArrowRight') target = (index + 1) % total
    if (e.key === 'ArrowLeft') target = (index - 1 + total) % total
    if (e.key === 'ArrowDown') target = Math.min(total - 1, index + 6)
    if (e.key === 'ArrowUp') target = Math.max(0, index - 6)
    const nextBooth = booths[target]
    if (nextBooth) {
      btnRefs.current[nextBooth.booth_id]?.focus()
      onPilih?.(nextBooth)
    }
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-[#141312]">
      {/* String lights & Stage overlay header to give editorial Noir & Champagne feel even over map image */}
      <div className="overflow-x-auto">
        <div
          className="relative mx-auto w-full min-w-[540px] transition-transform duration-200 sm:min-w-0"
          style={{
            aspectRatio: rasio,
            transform: zoom !== 1 ? `scale(${zoom})` : undefined,
            transformOrigin: 'center center',
          }}
        >
          {src ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={`Denah ${acara.name}`}
                className="absolute inset-0 h-full w-full object-fill opacity-60"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#131312]/50 via-[#131312]/35 to-[#131312]/55" />
            </>
          ) : (
            <>
              <div
                className="absolute inset-0"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(46,43,39,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(46,43,39,0.35) 1px, transparent 1px)',
                  backgroundSize: '40px 40px',
                }}
              />
              <div className="pointer-events-none absolute top-6 left-1/2 -translate-x-1/2 rounded-lg bg-primary px-8 py-1 text-[10px] font-bold tracking-[0.18em] text-[#131312] uppercase shadow-sm">
                Panggung
              </div>
              <div className="pointer-events-none absolute top-[45%] right-6 left-6 flex h-[9%] items-center justify-center rounded-lg bg-surface/65 text-[10px] font-medium tracking-wide text-muted">
                Lorong utama
              </div>
              <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-lg border border-primary/45 bg-bg/90 px-6 py-1 text-[10px] font-semibold tracking-[0.16em] text-ink uppercase">
                Pintu masuk
              </div>
            </>
          )}

          {/* Lampu gantung bazar dekoratif (D03) */}
          <div className="pointer-events-none absolute top-2 right-8 left-8 flex flex-col items-center">
            <div className="flex w-full max-w-lg justify-between px-4">
              {Array.from({ length: 18 }).map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 w-1.5 rounded-full bg-primary ${i % 2 === 0 ? 'opacity-90 shadow-[0_0_6px_#E5D5BC]' : 'opacity-45'}`}
                />
              ))}
            </div>
          </div>

          {/* Petak-petak Booth */}
          {booths.map((b, idx) => {
            const aktif = dipilih === b.booth_id
            const redup = cocokSet && !cocokSet.has(b.booth_id)
            const ukuran = formatUkuranBooth(b)
            const labelStatus = STATUS_BOOTH[b.status]?.label || b.status
            const aria = `Booth ${b.code}, ${labelStatus.toLowerCase()}, ${ukuran}, ${rupiah(b.price)}${b.business_name ? `, ditempati ${b.business_name}` : ''}`

            return (
              <button
                key={b.booth_id}
                ref={(el) => { btnRefs.current[b.booth_id] = el }}
                type="button"
                aria-label={aria}
                aria-pressed={aktif}
                title={`${b.code} · ${labelStatus}${b.business_name ? ` · ${b.business_name}` : ''}`}
                onClick={() => onPilih?.(b)}
                onKeyDown={(e) => pindahPanah(e, idx)}
                style={{
                  left: `${b.x_pct}%`,
                  top: `${b.y_pct}%`,
                  width: `${b.w_pct}%`,
                  height: `${b.h_pct}%`,
                }}
                className={`absolute flex flex-col items-center justify-center overflow-hidden rounded-xl border-[1.75px] px-1 text-center transition duration-200 ${
                  aktif
                    ? 'z-20 scale-[1.05] border-2 border-primary bg-primary-soft text-ink shadow-[0_0_20px_rgba(229,213,188,0.35)]'
                    : GAYA_BOOTH_2D[b.status] || GAYA_BOOTH_2D.closed
                } ${redup && !aktif ? 'opacity-25' : ''}`}
              >
                <span className="inline-flex items-center gap-1 font-display text-[11px] leading-none font-bold sm:text-xs">
                  {b.status === 'filled' && b.design_color && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/40"
                      style={{ backgroundColor: b.design_color }}
                    />
                  )}
                  <span>{b.code}</span>
                </span>
                <span className="mt-0.5 hidden truncate text-[9px] leading-tight opacity-85 sm:block max-w-full">
                  {b.status === 'filled' && (b.design_sign_text || b.business_name)
                    ? (b.design_sign_text || b.business_name)
                    : ukuran}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Tombol Zoom +/- (M01) */}
      {tampilkanZoom && (
        <div className="absolute right-3 bottom-3 z-20 flex flex-col overflow-hidden rounded-xl border border-line bg-surface/95 shadow-lg">
          <button
            type="button"
            aria-label="Perbesar denah"
            onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.15).toFixed(2)))}
            className="grid h-8 w-8 place-items-center text-ink-2 hover:bg-surface-2 hover:text-ink"
          >
            <Icon name="plus" size={14} />
          </button>
          <button
            type="button"
            aria-label="Perkecil denah"
            onClick={() => setZoom((z) => Math.max(0.85, +(z - 0.15).toFixed(2)))}
            className="grid h-8 w-8 place-items-center border-t border-line text-ink-2 hover:bg-surface-2 hover:text-ink"
          >
            <Icon name="minus" size={14} />
          </button>
        </div>
      )}
    </div>
  )
}

// ---------------- Denah 3D Isometrik Interaktif (D10 · Denah 3D publik) ----------------

const WARNA_DESAIN_DEFAULT = {
  default: '#8F6D3F',
}

function warnaAtap(c) {
  if (!c || c === 'default') return WARNA_DESAIN_DEFAULT.default
  return c
}

export function Denah3D({ acara, booths = [], dipilih, onPilih, cocokSet = null }) {
  const [rotasi, setRotasi] = useState(-32) // derajat yaw isometrik
  const [zoom, setZoom] = useState(1)
  const dragRef = useRef(null)

  function mulaiGeser(e) {
    const clientX = e.touches ? e.touches[0].clientX : e.clientX
    dragRef.current = { x: clientX, awal: rotasi }
  }
  function saatGeser(e) {
    if (!dragRef.current) return
    const clientX = e.touches ? e.touches[0].clientX : e.clientX
    const dx = clientX - dragRef.current.x
    setRotasi(Math.max(-58, Math.min(-10, dragRef.current.awal + dx * 0.2)))
  }
  function selesaiGeser() {
    dragRef.current = null
  }

  // Proyeksi isometrik (x: 0..100, y: 0..100, z: tinggi) -> koordinat SVG 900 x 560
  const rad = (rotasi * Math.PI) / 180
  const cosA = Math.cos(rad)
  const sinA = Math.sin(rad)
  const TILT = 0.54
  const SKALA = 4.6 * zoom
  const CX = 450
  const CY = 285

  const proy = (nx, ny, nz = 0) => {
    const dx = nx - 50
    const dy = ny - 50
    const rx = dx * cosA - dy * sinA
    const ry = dx * sinA + dy * cosA
    return [CX + rx * SKALA, CY + ry * SKALA * TILT - nz * zoom]
  }

  const poinStr = (pts) => pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

  // Urutkan belakang ke depan (painter's algorithm) agar booth depan menutupi belakang
  const terurut = useMemo(() => {
    return [...booths].sort((a, b) => {
      const da = (Number(a.x_pct) - 50) * sinA + (Number(a.y_pct) - 50) * cosA
      const db = (Number(b.x_pct) - 50) * sinA + (Number(b.y_pct) - 50) * cosA
      return da - db
    })
  }, [booths, sinA, cosA])

  const lantai = [proy(0, 0, 0), proy(100, 0, 0), proy(100, 100, 0), proy(0, 100, 0)]
  const panggungAlas = [proy(32, 2, 0), proy(68, 2, 0), proy(68, 10, 0), proy(32, 10, 0)]
  const panggungAtas = [proy(32, 2, 12), proy(68, 2, 12), proy(68, 10, 12), proy(32, 10, 12)]

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-line bg-[#0F0F0E] select-none"
      onMouseDown={mulaiGeser}
      onMouseMove={saatGeser}
      onMouseUp={selesaiGeser}
      onMouseLeave={selesaiGeser}
      onTouchStart={mulaiGeser}
      onTouchMove={saatGeser}
      onTouchEnd={selesaiGeser}
      onWheel={(e) => {
        if (Math.abs(e.deltaY) < 4) return
        setZoom((z) => Math.max(0.75, Math.min(1.35, +(z - e.deltaY * 0.0008).toFixed(2))))
      }}
    >
      <div className="pointer-events-none flex items-center justify-between px-4 pt-3 text-xs text-muted">
        <span>{acara?.name} · Denah 3D</span>
        <span>Seret untuk memutar, tombol +/− untuk zoom</span>
      </div>

      <svg
        viewBox="0 0 900 540"
        className="h-auto w-full cursor-grab active:cursor-grabbing"
        role="img"
        aria-label={`Denah 3D ${acara?.name || 'Acara'}`}
      >
        {/* Alas lapangan */}
        <polygon points={poinStr(lantai)} fill="#181715" stroke="#C9A97A" strokeOpacity="0.45" strokeWidth="1.4" />

        {/* Lorong tengah */}
        <polygon
          points={poinStr([proy(4, 44, 0), proy(96, 44, 0), proy(96, 54, 0), proy(4, 54, 0)])}
          fill="#211F1C"
        />

        {/* String lights di belakang panggung */}
        {Array.from({ length: 14 }).map((_, i) => {
          const [lx, ly] = proy(10 + i * 6.2, -3, 36)
          return (
            <g key={i}>
              <circle cx={lx} cy={ly} r={4.5} fill="#E5D5BC" opacity="0.18" />
              <circle cx={lx} cy={ly} r={2.1} fill="#F2EEE7" />
            </g>
          )
        })}

        {/* Panggung Champagne */}
        <polygon
          points={poinStr([panggungAlas[3], panggungAlas[2], panggungAtas[2], panggungAtas[3]])}
          fill="#B9A27E"
        />
        <polygon
          points={poinStr([panggungAlas[1], panggungAlas[2], panggungAtas[2], panggungAtas[1]])}
          fill="#9E8865"
        />
        <polygon points={poinStr(panggungAtas)} fill="#E5D5BC" />

        {/* Tiang gerbang pintu masuk */}
        {[42, 58].map((gx) => {
          const [bx, by] = proy(gx, 98, 0)
          const [tx, ty] = proy(gx, 98, 30)
          return (
            <line
              key={gx}
              x1={bx}
              y1={by}
              x2={tx}
              y2={ty}
              stroke="#C9A97A"
              strokeWidth={6 * zoom}
              strokeLinecap="round"
            />
          )
        })}

        {/* Balok / Tenda Booth */}
        {terurut.map((b) => {
          const x1 = Number(b.x_pct)
          const y1 = Number(b.y_pct)
          const x2 = x1 + Number(b.w_pct)
          const y2 = y1 + Number(b.h_pct)
          const aktif = dipilih === b.booth_id
          const redup = cocokSet && !cocokSet.has(b.booth_id) && !aktif
          const h = b.status === 'filled' ? 24 : 20

          const b0 = proy(x1, y1, 0)
          const b1 = proy(x2, y1, 0)
          const b2 = proy(x2, y2, 0)
          const b3 = proy(x1, y2, 0)
          const t0 = proy(x1, y1, h)
          const t1 = proy(x2, y1, h)
          const t2 = proy(x2, y2, h)
          const t3 = proy(x1, y2, h)
          const puncak = proy((x1 + x2) / 2, (y1 + y2) / 2, h + 13)
          const labelPos = proy((x1 + x2) / 2, (y1 + y2) / 2, h + (b.status === 'filled' ? 22 : 12))

          const isTerisi = b.status === 'filled'
          const atap = warnaAtap(b.design_color)
          const tpl = b.design_template || 'tenda'

          // Warna balok kaca untuk Tersedia (hijau), Dipesan (merah muda), Dipilih (champagne)
          const stroke = aktif
            ? '#E5D5BC'
            : b.status === 'available'
              ? '#9FD8C0'
              : b.status === 'booked'
                ? '#D98FA3'
                : '#6F6A62'
          const fillTop = aktif
            ? 'rgba(229,213,188,0.42)'
            : b.status === 'available'
              ? 'rgba(159,216,192,0.22)'
              : b.status === 'booked'
                ? 'rgba(217,143,163,0.22)'
                : 'rgba(111,106,98,0.2)'
          const fillSide = aktif
            ? 'rgba(229,213,188,0.26)'
            : b.status === 'available'
              ? 'rgba(27,42,36,0.68)'
              : b.status === 'booked'
                ? 'rgba(46,31,36,0.68)'
                : 'rgba(36,34,31,0.75)'

          return (
            <g
              key={b.booth_id}
              onClick={(e) => { e.stopPropagation(); onPilih?.(b) }}
              className="cursor-pointer transition-opacity"
              opacity={redup ? 0.28 : 1}
            >
              {isTerisi ? (
                <>
                  {/* Dinding booth terkonfirmasi */}
                  <polygon points={poinStr([b3, b2, t2, t3])} fill="#DDD5C8" stroke="#2E2B27" strokeWidth="0.9" />
                  <polygon points={poinStr([b1, b2, t2, t1])} fill="#C5BCAE" stroke="#2E2B27" strokeWidth="0.9" />
                  <polygon points={poinStr([b0, b3, t3, t0])} fill="#CFC7B9" stroke="#2E2B27" strokeWidth="0.9" />
                  {tpl === 'tenda' ? (
                    <>
                      <polygon points={poinStr([t0, t1, puncak])} fill={atap} opacity="0.85" />
                      <polygon points={poinStr([t1, t2, puncak])} fill={atap} opacity="0.72" />
                      <polygon points={poinStr([t2, t3, puncak])} fill={atap} />
                      <polygon points={poinStr([t3, t0, puncak])} fill={atap} opacity="0.9" />
                    </>
                  ) : (
                    <polygon points={poinStr([t0, t1, t2, t3])} fill={atap} stroke="#131312" strokeWidth="0.8" />
                  )}
                  {aktif && (
                    <polygon points={poinStr([b0, b1, b2, b3])} fill="none" stroke="#E5D5BC" strokeWidth="2.4" />
                  )}
                </>
              ) : (
                <>
                  {/* Kotak kaca transparan (Tersedia / Dipesan / Ditutup) sesuai D10 */}
                  <polygon points={poinStr([b3, b2, t2, t3])} fill={fillSide} stroke={stroke} strokeWidth={aktif ? 2 : 1.1} />
                  <polygon points={poinStr([b1, b2, t2, t1])} fill={fillSide} stroke={stroke} strokeWidth={aktif ? 2 : 1.1} />
                  <polygon points={poinStr([b0, b3, t3, t0])} fill={fillSide} stroke={stroke} strokeWidth={aktif ? 2 : 1.1} />
                  <polygon points={poinStr([t0, t1, t2, t3])} fill={fillTop} stroke={stroke} strokeWidth={aktif ? 2.2 : 1.2} />
                </>
              )}

              {/* Label kode mengambang */}
              <g transform={`translate(${labelPos[0].toFixed(1)}, ${labelPos[1].toFixed(1)})`}>
                <rect
                  x="-15"
                  y="-9"
                  width="30"
                  height="17"
                  rx="8.5"
                  fill={aktif ? '#E5D5BC' : '#131312'}
                  stroke={aktif ? '#E5D5BC' : stroke}
                  strokeWidth="1"
                />
                <text
                  x="0"
                  y="3"
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                  fill={aktif ? '#131312' : '#F2EEE7'}
                >
                  {b.code}
                </text>
              </g>
            </g>
          )
        })}
      </svg>

      {/* Legenda bawah + Zoom controls (D10) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-ink-2">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-tersedia" /> Tersedia: kotak kaca hijau
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-dipesan" /> Dipesan: kotak kaca merah muda
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-terisi" /> Terisi: tenda dengan warna usaha
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.12).toFixed(2)))}
            aria-label="Perkecil 3D"
            className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface hover:text-ink"
          >
            <Icon name="minus" size={13} />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.35, +(z + 0.12).toFixed(2)))}
            aria-label="Perbesar 3D"
            className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface hover:text-ink"
          >
            <Icon name="plus" size={13} />
          </button>
        </div>
      </div>
    </div>
  )
}
