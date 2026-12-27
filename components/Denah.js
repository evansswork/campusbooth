// Denah interaktif 2D & 3D Isometrik CampusBooth (Figma D03, D10, D17, D18, M01, M05).
// Posisi booth memakai x_pct, y_pct, w_pct, h_pct terhadap kanvas denah + aspect-ratio: map_width_px / map_height_px.
// Realtime berlangganan tabel booths, applications, booth_designs, events.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/component'
import { BUCKET, linkPublik } from '@/lib/storage'
import { STATUS_BOOTH } from '@/lib/label'
import { rupiah, ukuranMeter } from '@/lib/format'
import { hexWarnaBooth } from '@/lib/palet'
import { Icon } from '@/components/ui'

// Gaya petak booth 2D sesuai Figma 01 · Design System:
// Tersedia: garis utuh #9FD8C0 + latar #1B2A24
// Dipesan: garis putus-putus #D98FA3 + latar #2E1F24
// Terisi / Ditutup: garis redup #6F6A62 + latar #1C1B19
// Dipilih: garis #E5D5BC + pendar champagne
const GAYA_BOOTH_2D = {
  available:
    'border-solid border-tersedia bg-[#182A23]/95 text-tersedia-ink shadow-[inset_0_1px_0_rgba(159,216,192,0.22)] hover:-translate-y-0.5 hover:bg-[#1E352C] hover:z-10 hover:shadow-[0_10px_24px_-6px_rgba(159,216,192,0.45)]',
  booked:
    'border-dashed border-dipesan bg-[#2B1D22]/95 text-dipesan-ink hover:-translate-y-0.5 hover:bg-[#352329] hover:z-10 hover:shadow-[0_8px_20px_-6px_rgba(217,143,163,0.35)]',
  filled:
    'border-solid border-terisi/75 bg-[#201E1B]/95 text-ink-2 hover:-translate-y-0.5 hover:border-primary/45 hover:bg-[#272420] hover:z-10',
  closed:
    'border-dashed border-terisi/40 bg-[#151412]/85 text-muted opacity-70',
}

export const formatUkuranBooth = (b) => ukuranMeter(b?.width_m, b?.length_m) || '—'

// Ditandai Ketua lewat fasilitas booth, bukan ditebak dari posisinya di denah
export const dekatPanggung = (b) => (b?.facilities || []).includes('dekat_panggung')

export function posisiDeskriptif(b, semua = []) {
  if (!b) return ''
  const baris = String(b.code || '').replace(/[0-9]/g, '') || 'Utama'
  const nomor = parseInt(String(b.code || '').replace(/\D/g, ''), 10)
  const tetangga = []
  if (!Number.isNaN(nomor)) {
    const kiri = semua.find((x) => x.code === `${baris}${nomor - 1}`)
    const kanan = semua.find((x) => x.code === `${baris}${nomor + 1}`)
    if (kiri) tetangga.push(kiri)
    if (kanan) tetangga.push(kanan)
  }
  return {
    ringkas: `Baris ${baris}${dekatPanggung(b) ? ', dekat panggung' : ', area pengunjung'}`,
    tetangga,
  }
}

// Ambil booth + dengarkan perubahan realtime. Memanggil onPerubahan(lama, baru) agar D18 toast muncul jika booth dipilih baru diambil.
export function useBooths(eventId, awal = [], onPerubahan) {
  const [state, setState] = useState({ eventId, data: awal })
  const [memuat, setMemuat] = useState(false)
  const [galat, setGalat] = useState(false)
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
    const { data, error } = await createClient()
      .from('public_booth_status')
      .select('*')
      .eq('event_id', eventId)
      .order('code')
    setGalat(Boolean(error))
    if (error) console.error('Gagal menyegarkan status booth:', error.message)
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

  return [booths, muat, memuat, setMemuat, galat]
}

export function Legenda({ tampilkanDipilih = true, tampilkanDitutup = false }) {
  const daftar = [
    { key: 'available', label: STATUS_BOOTH.available.label, swatch: 'border-tersedia bg-tersedia-soft' },
    { key: 'booked', label: STATUS_BOOTH.booked.label, swatch: 'border-dashed border-dipesan bg-dipesan-soft' },
    { key: 'filled', label: STATUS_BOOTH.filled.label, swatch: 'border-terisi bg-surface-2' },
    ...(tampilkanDitutup
      ? [{ key: 'closed', label: STATUS_BOOTH.closed.label, swatch: 'border-dashed border-terisi/70 bg-[#151412]' }]
      : []),
    ...(tampilkanDipilih
      ? [{ key: 'selected', label: 'Dipilih', swatch: 'border-primary bg-primary shadow-[0_0_8px_rgba(229,213,188,0.5)]' }]
      : []),
  ]
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-2">
      {daftar.map((d) => (
        <span key={d.key} className="inline-flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-[4px] border ${d.swatch}`} aria-hidden="true" />
          <span>{d.label}</span>
        </span>
      ))}
    </div>
  )
}

// Skeleton shimmer saat memuat denah (D17)
export function DenahSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-[#141311]">
      <div className="flex items-center justify-between border-b border-line bg-[#11100F] px-4 py-2.5">
        <div className="skeleton h-4 w-44 rounded-lg" />
        <div className="skeleton h-4 w-28 rounded-lg" />
      </div>
      <div className="p-5">
        <div className="skeleton mx-auto mb-6 h-7 w-36 rounded-lg" />
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="skeleton h-16 rounded-xl" />
          ))}
        </div>
        <div className="mt-6 flex items-center justify-center gap-2.5 text-xs text-muted">
          <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-muted border-t-primary" />
          <span>Memuat denah dan status booth terbaru…</span>
        </div>
      </div>
    </div>
  )
}

// ---------------- Denah 2D Interaktif (D03, M01, M05) ----------------

export default function Denah({
  acara,
  booths = [],
  dipilih,
  onPilih,
  cocokSet = null,
  tampilkanZoom = true,
  tampilkanDitutup = false,
}) {
  const supabase = useMemo(() => createClient(), [])
  const [zoom, setZoom] = useState(1)
  const btnRefs = useRef({})

  const src = acara?.map_image_path ? linkPublik(supabase, BUCKET.DENAH, acara.map_image_path) : null
  const rasio =
    acara?.map_width_px && acara?.map_height_px
      ? `${acara.map_width_px} / ${acara.map_height_px}`
      : '16 / 10'

  const jmlTersedia = useMemo(() => booths.filter((b) => b.status === 'available').length, [booths])
  const infoLahan =
    acara?.area_width_m && acara?.area_length_m
      ? `${Number(acara.area_width_m)} × ${Number(acara.area_length_m)} m`
      : null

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
    <div className="overflow-hidden rounded-2xl border border-line bg-[#141311] shadow-[0_20px_50px_-20px_rgba(0,0,0,0.7)]">
      {/* Header Bar Denah */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-[#11100F] px-4 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-2 text-ink-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-tersedia shadow-[0_0_8px_rgba(159,216,192,0.6)]" />
          <span className="truncate font-semibold text-ink">{acara?.name || 'Denah Area'}</span>
          {infoLahan && (
            <>
              <span className="text-line">·</span>
              <span className="shrink-0 text-muted">Lahan {infoLahan}</span>
            </>
          )}
        </div>
        <span className="text-[11px] text-muted">
          <b className="font-semibold text-tersedia">{jmlTersedia}</b>/{booths.length} lapak tersedia
        </span>
      </div>

      {/* Kanvas Denah 2D */}
      <div className="overflow-auto bg-[#121110]">
        <div
          className="relative mx-auto min-w-[560px] transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:min-w-0"
          style={{
            aspectRatio: rasio,
            width: `${Math.round(zoom * 100)}%`,
          }}
        >
          {src ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={`Denah ${acara.name}`}
                className="absolute inset-0 h-full w-full object-fill opacity-25 contrast-125 mix-blend-luminosity"
              />
              <div
                className="absolute inset-0"
                style={{
                  backgroundImage:
                    'radial-gradient(ellipse at 50% 0%, rgba(229,213,188,0.12) 0%, transparent 55%), radial-gradient(ellipse at 50% 50%, rgba(19,19,18,0.2) 0%, rgba(16,15,14,0.82) 100%)',
                }}
              />
              <div
                className="pointer-events-none absolute inset-0 opacity-45"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(46,43,39,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(46,43,39,0.4) 1px, transparent 1px)',
                  backgroundSize: '40px 40px',
                }}
              />
            </>
          ) : (
            <>
              <div
                className="absolute inset-0"
                style={{
                  backgroundImage:
                    'radial-gradient(ellipse 55% 32% at 50% 4%, rgba(229,213,188,0.14) 0%, transparent 70%), linear-gradient(to right, rgba(46,43,39,0.38) 1px, transparent 1px), linear-gradient(to bottom, rgba(46,43,39,0.38) 1px, transparent 1px)',
                  backgroundSize: '100% 100%, 36px 36px, 36px 36px',
                }}
              />
              <div className="pointer-events-none absolute top-[44%] right-5 left-5 flex h-[11%] items-center justify-center rounded-xl border border-dashed border-line/80 bg-[#181715]/75 px-4">
                <div className="h-px flex-1 border-t border-dashed border-line" />
                <span className="px-3 text-[10px] font-semibold tracking-[0.2em] text-muted uppercase">
                  Lorong Pengunjung
                </span>
                <div className="h-px flex-1 border-t border-dashed border-line" />
              </div>
            </>
          )}

          {/* Bingkai batas area dalam */}
          <div className="pointer-events-none absolute inset-2.5 rounded-xl border border-primary/12" />

          {/* Rangkaian lampu gantung bazar melengkung */}
          <svg
            viewBox="0 0 600 32"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute top-1 right-10 left-10 h-6 w-[calc(100%-5rem)]"
          >
            <path
              d="M 8 4 Q 150 24 300 8 Q 450 24 592 4"
              fill="none"
              stroke="#C9A97A"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
            {Array.from({ length: 15 }).map((_, i) => {
              const t = i / 14
              const x = 16 + t * 568
              const wave = Math.sin(t * Math.PI * 2 - Math.PI / 2) * 5 + 12
              return (
                <g key={i}>
                  <circle cx={x} cy={wave} r="4.5" fill="#E5D5BC" opacity="0.16" />
                  <circle cx={x} cy={wave} r="1.9" fill="#F4EFE6" opacity={i % 2 === 0 ? '0.95' : '0.6'} />
                </g>
              )
            })}
          </svg>

          {/* Landmark Panggung */}
          <div className="pointer-events-none absolute top-3.5 left-1/2 flex -translate-x-1/2 flex-col items-center">
            <div className="flex items-center gap-2 rounded-lg border border-primary/60 bg-gradient-to-b from-[#ECE0CB] to-[#CBB089] px-6 py-1 text-[10px] font-extrabold tracking-[0.22em] text-[#131312] uppercase shadow-[0_6px_20px_rgba(229,213,188,0.22)]">
              <span>Panggung</span>
            </div>
          </div>

          {/* Landmark Pintu Masuk */}
          <div className="pointer-events-none absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5">
            <span className="h-2.5 w-1.5 rounded-full bg-tan/80" />
            <div className="rounded-full border border-primary/40 bg-[#141311]/95 px-4 py-0.5 text-[9.5px] font-bold tracking-[0.2em] text-ink-2 uppercase shadow-md">
              Pintu Masuk
            </div>
            <span className="h-2.5 w-1.5 rounded-full bg-tan/80" />
          </div>

          {/* Petak-petak Booth */}
          {booths.map((b, idx) => {
            const aktif = dipilih === b.booth_id
            const redup = cocokSet && !cocokSet.has(b.booth_id)
            const ukuran = formatUkuranBooth(b)
            const labelStatus = STATUS_BOOTH[b.status]?.label || b.status
            const teksSub =
              b.status === 'filled' && (b.design_sign_text || b.business_name)
                ? b.design_sign_text || b.business_name
                : ukuran
            const aria = `Booth ${b.code}, ${labelStatus.toLowerCase()}, ${ukuran}, ${rupiah(b.price)}${b.business_name ? `, ditempati ${b.business_name}` : ''}`

            return (
              <button
                key={b.booth_id}
                ref={(el) => {
                  btnRefs.current[b.booth_id] = el
                }}
                type="button"
                aria-label={aria}
                aria-pressed={aktif}
                title={`${b.code} · ${labelStatus} · ${rupiah(b.price)}${b.business_name ? ` · ${b.business_name}` : ''}`}
                onClick={() => onPilih?.(b)}
                onKeyDown={(e) => pindahPanah(e, idx)}
                style={{
                  left: `${b.x_pct}%`,
                  top: `${b.y_pct}%`,
                  width: `${b.w_pct}%`,
                  height: `${b.h_pct}%`,
                }}
                className={`group absolute flex flex-col items-center justify-center overflow-hidden rounded-xl border-[1.75px] px-1 text-center transition-[transform,background-color,border-color,box-shadow,opacity,filter] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95 ${
                  aktif
                    ? 'z-20 scale-[1.07] border-solid border-primary bg-[#2C271F] text-ink shadow-[0_0_0_3px_rgba(229,213,188,0.22),0_12px_28px_-4px_rgba(229,213,188,0.42)]'
                    : GAYA_BOOTH_2D[b.status] || GAYA_BOOTH_2D.closed
                } ${redup && !aktif ? 'opacity-25 saturate-50' : ''}`}
              >
                {b.status === 'filled' && b.design_color && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-1 opacity-90"
                    style={{ backgroundColor: hexWarnaBooth(b.design_color) }}
                  />
                )}
                {aktif && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_6px_#E5D5BC]"
                  />
                )}
                <span className="inline-flex items-center gap-1 font-display text-[11px] leading-none font-extrabold tracking-tight sm:text-xs">
                  <span>{b.code}</span>
                </span>
                <span className="mt-0.5 hidden max-w-full truncate text-[9px] leading-tight font-medium opacity-85 sm:block">
                  {teksSub}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Footer Legenda + Kontrol Zoom */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-[#11100F] px-4 py-2.5">
        <Legenda tampilkanDitutup={tampilkanDitutup} />

        {tampilkanZoom && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Perkecil denah"
              disabled={zoom <= 0.85}
              onClick={() => setZoom((z) => Math.max(0.85, +(z - 0.15).toFixed(2)))}
              className="cb-press grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface text-ink-2 hover:border-primary/40 hover:text-ink disabled:opacity-40"
            >
              <Icon name="minus" size={13} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="Reset ukuran denah"
              className="cb-press h-7 min-w-[46px] rounded-lg border border-line bg-surface px-2 text-[11px] font-semibold text-ink-2 tabular-nums hover:border-primary/40 hover:text-ink"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Perbesar denah"
              disabled={zoom >= 1.45}
              onClick={() => setZoom((z) => Math.min(1.45, +(z + 0.15).toFixed(2)))}
              className="cb-press grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface text-ink-2 hover:border-primary/40 hover:text-ink disabled:opacity-40"
            >
              <Icon name="plus" size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------- Denah 3D Isometrik Interaktif (D10 · Denah 3D publik) ----------------

export function Denah3D({ acara, booths = [], dipilih, onPilih, cocokSet = null, tampilkanDitutup = false }) {
  const [rotasi, setRotasi] = useState(-32)
  const [zoom, setZoom] = useState(1)
  const [hoverId, setHoverId] = useState(null)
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

  const rad = (rotasi * Math.PI) / 180
  const cosA = Math.cos(rad)
  const sinA = Math.sin(rad)
  const TILT = 0.54
  const SKALA = 4.65 * zoom
  const CX = 450
  const CY = 282

  const proy = (nx, ny, nz = 0) => {
    const dx = nx - 50
    const dy = ny - 50
    const rx = dx * cosA - dy * sinA
    const ry = dx * sinA + dy * cosA
    return [CX + rx * SKALA, CY + ry * SKALA * TILT - nz * zoom]
  }

  const poinStr = (pts) => pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

  const terurut = useMemo(() => {
    return [...booths].sort((a, b) => {
      const da = (Number(a.x_pct) - 50) * sinA + (Number(a.y_pct) - 50) * cosA
      const db = (Number(b.x_pct) - 50) * sinA + (Number(b.y_pct) - 50) * cosA
      return da - db
    })
  }, [booths, sinA, cosA])

  const lantaiAtas = [proy(0, 0, 0), proy(100, 0, 0), proy(100, 100, 0), proy(0, 100, 0)]
  const lantaiBawah = [proy(0, 0, -10), proy(100, 0, -10), proy(100, 100, -10), proy(0, 100, -10)]
  const lantaiDalam = [proy(2.5, 2.5, 0), proy(97.5, 2.5, 0), proy(97.5, 97.5, 0), proy(2.5, 97.5, 0)]

  const panggungAlas = [proy(30, 2, 0), proy(70, 2, 0), proy(70, 10.5, 0), proy(30, 10.5, 0)]
  const panggungAtas = [proy(30, 2, 12), proy(70, 2, 12), proy(70, 10.5, 12), proy(30, 10.5, 12)]
  const backdropPanggung = [proy(33, 2.2, 12), proy(67, 2.2, 12), proy(67, 2.2, 31), proy(33, 2.2, 31)]
  const posLabelPanggung = proy(50, 2.2, 22)

  const titikLampu = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12
    const sag = Math.sin(t * Math.PI) * 5
    return proy(12 + t * 76, -2, 39 - sag)
  })

  const tiangKiriBawah = proy(41, 98, 0)
  const tiangKiriAtas = proy(41, 98, 30)
  const tiangKananBawah = proy(59, 98, 0)
  const tiangKananAtas = proy(59, 98, 30)
  const posLabelMasuk = proy(50, 98, 31)

  const sudahDiubah = Math.abs(rotasi - -32) > 0.5 || Math.abs(zoom - 1) > 0.01

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-line bg-[#11100F] shadow-[0_20px_50px_-20px_rgba(0,0,0,0.7)] select-none"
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
      {/* Header Bar 3D */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-[#11100F] px-4 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-primary shadow-[0_0_8px_rgba(229,213,188,0.6)]" />
          <span className="truncate font-semibold text-ink">{acara?.name || 'Denah Acara'}</span>
          <span className="text-line">·</span>
          <span className="shrink-0 text-muted">Tampilan 3D</span>
        </div>
        <span className="text-[11px] text-muted">Seret untuk memutar · Klik booth untuk detail</span>
      </div>

      <svg
        viewBox="0 0 900 540"
        className="h-auto w-full cursor-grab bg-[#0E0E0D] active:cursor-grabbing"
        role="img"
        aria-label={`Denah 3D ${acara?.name || 'Acara'}`}
      >
        <defs>
          <linearGradient id="d3-floor" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1F1D19" />
            <stop offset="55%" stopColor="#171614" />
            <stop offset="100%" stopColor="#12110F" />
          </linearGradient>
          <radialGradient id="d3-ambient" cx="50%" cy="45%" r="52%">
            <stop offset="0%" stopColor="#E5D5BC" stopOpacity="0.09" />
            <stop offset="100%" stopColor="#E5D5BC" stopOpacity="0" />
          </radialGradient>
        </defs>

        <ellipse cx="450" cy="275" rx="400" ry="210" fill="url(#d3-ambient)" />

        {/* Ketebalan plat lantai 3D */}
        <polygon
          points={poinStr([lantaiAtas[3], lantaiAtas[0], lantaiBawah[0], lantaiBawah[3]])}
          fill="#1A1815"
          stroke="#C9A97A"
          strokeOpacity="0.3"
          strokeWidth="1"
        />
        <polygon
          points={poinStr([lantaiAtas[2], lantaiAtas[3], lantaiBawah[3], lantaiBawah[2]])}
          fill="#12110F"
          stroke="#C9A97A"
          strokeOpacity="0.24"
          strokeWidth="1"
        />

        {/* Permukaan lantai utama */}
        <polygon
          points={poinStr(lantaiAtas)}
          fill="url(#d3-floor)"
          stroke="#C9A97A"
          strokeOpacity="0.58"
          strokeWidth="1.5"
        />
        <polygon
          points={poinStr(lantaiDalam)}
          fill="none"
          stroke="#2E2B27"
          strokeOpacity="0.9"
          strokeWidth="1"
        />

        {/* Grid isometrik */}
        {[12.5, 25, 37.5, 50, 62.5, 75, 87.5].map((g) => {
          const [vx1, vy1] = proy(g, 2.5, 0)
          const [vx2, vy2] = proy(g, 97.5, 0)
          const [hx1, hy1] = proy(2.5, g, 0)
          const [hx2, hy2] = proy(97.5, g, 0)
          return (
            <g key={g} stroke="#2A2723" strokeOpacity="0.55" strokeWidth="0.9">
              <line x1={vx1} y1={vy1} x2={vx2} y2={vy2} />
              <line x1={hx1} y1={hy1} x2={hx2} y2={hy2} />
            </g>
          )
        })}

        {/* Lorong utama */}
        <polygon
          points={poinStr([proy(3, 43, 0), proy(97, 43, 0), proy(97, 55, 0), proy(3, 55, 0)])}
          fill="#22201C"
          stroke="#35312B"
          strokeWidth="0.9"
        />
        <line
          x1={proy(6, 49, 0)[0]}
          y1={proy(6, 49, 0)[1]}
          x2={proy(94, 49, 0)[0]}
          y2={proy(94, 49, 0)[1]}
          stroke="#C9A97A"
          strokeOpacity="0.28"
          strokeWidth="1"
          strokeDasharray="5 6"
        />
        <polygon
          points={poinStr([proy(41, 55, 0), proy(59, 55, 0), proy(59, 98, 0), proy(41, 98, 0)])}
          fill="#1E1C19"
          opacity="0.7"
        />

        {/* Lampu gantung */}
        <polyline
          points={poinStr(titikLampu)}
          fill="none"
          stroke="#C9A97A"
          strokeOpacity="0.35"
          strokeWidth="1"
        />
        {titikLampu.map(([lx, ly], i) => (
          <g key={i}>
            <circle cx={lx} cy={ly} r={5} fill="#E5D5BC" opacity="0.18" />
            <circle cx={lx} cy={ly} r={2.1} fill="#F4EFE6" />
          </g>
        ))}

        {/* Panggung Utama Champagne + Backdrop */}
        <polygon
          points={poinStr(backdropPanggung)}
          fill="#211E1A"
          stroke="#C9A97A"
          strokeOpacity="0.7"
          strokeWidth="1.2"
        />
        <polygon
          points={poinStr([panggungAlas[3], panggungAlas[2], panggungAtas[2], panggungAtas[3]])}
          fill="#B9A27E"
        />
        <polygon
          points={poinStr([panggungAlas[0], panggungAlas[3], panggungAtas[3], panggungAtas[0]])}
          fill="#9E8865"
        />
        <polygon points={poinStr(panggungAtas)} fill="#E5D5BC" />
        <text
          x={posLabelPanggung[0]}
          y={posLabelPanggung[1] + 3}
          textAnchor="middle"
          fontSize="8.5"
          fontWeight="800"
          letterSpacing="1.8"
          fill="#E5D5BC"
        >
          PANGGUNG
        </text>

        {/* Balok / Tenda Booth */}
        {terurut.map((b) => {
          const x1 = Number(b.x_pct)
          const y1 = Number(b.y_pct)
          const x2 = x1 + Number(b.w_pct)
          const y2 = y1 + Number(b.h_pct)
          const aktif = dipilih === b.booth_id
          const diHover = hoverId === b.booth_id
          const redup = cocokSet && !cocokSet.has(b.booth_id) && !aktif
          const isTerisi = b.status === 'filled'
          const h = isTerisi ? 24 : 20

          const b0 = proy(x1, y1, 0)
          const b1 = proy(x2, y1, 0)
          const b2 = proy(x2, y2, 0)
          const b3 = proy(x1, y2, 0)
          const t0 = proy(x1, y1, h)
          const t1 = proy(x2, y1, h)
          const t2 = proy(x2, y2, h)
          const t3 = proy(x1, y2, h)
          const puncak = proy((x1 + x2) / 2, (y1 + y2) / 2, h + 13)
          const atapTengah = proy((x1 + x2) / 2, (y1 + y2) / 2, isTerisi ? h + 11 : h)
          const tinggiLabel = h + (isTerisi ? 24 : 15) + (aktif || diHover ? 4 : 0)
          const labelPos = proy((x1 + x2) / 2, (y1 + y2) / 2, tinggiLabel)

          const atap = hexWarnaBooth(b.design_color)
          const tpl = (b.design_template || 'tenda').toLowerCase()

          const stroke = aktif
            ? '#E5D5BC'
            : b.status === 'available'
              ? '#9FD8C0'
              : b.status === 'booked'
                ? '#D98FA3'
                : '#6F6A62'
          const fillTop = aktif
            ? 'rgba(229,213,188,0.48)'
            : b.status === 'available'
              ? diHover
                ? 'rgba(159,216,192,0.38)'
                : 'rgba(159,216,192,0.26)'
              : b.status === 'booked'
                ? 'rgba(217,143,163,0.25)'
                : 'rgba(111,106,98,0.22)'
          const fillFront = aktif
            ? 'rgba(229,213,188,0.3)'
            : b.status === 'available'
              ? 'rgba(27,46,39,0.76)'
              : b.status === 'booked'
                ? 'rgba(48,31,37,0.76)'
                : 'rgba(36,34,31,0.78)'
          const fillLeft = aktif
            ? 'rgba(201,169,122,0.26)'
            : b.status === 'available'
              ? 'rgba(21,36,31,0.82)'
              : b.status === 'booked'
                ? 'rgba(39,25,30,0.82)'
                : 'rgba(29,27,25,0.82)'

          const pad = 1.4
          const haloAlas = aktif
            ? [proy(x1 - pad, y1 - pad, 0.2), proy(x2 + pad, y1 - pad, 0.2), proy(x2 + pad, y2 + pad, 0.2), proy(x1 - pad, y2 + pad, 0.2)]
            : null

          return (
            <g
              key={b.booth_id}
              onClick={(e) => {
                e.stopPropagation()
                onPilih?.(b)
              }}
              onMouseEnter={() => setHoverId(b.booth_id)}
              onMouseLeave={() => setHoverId((id) => (id === b.booth_id ? null : id))}
              className="cursor-pointer transition-opacity duration-200"
              opacity={redup ? 0.26 : 1}
            >
              {haloAlas && (
                <polygon
                  points={poinStr(haloAlas)}
                  fill="rgba(229,213,188,0.16)"
                  stroke="#E5D5BC"
                  strokeWidth="1.5"
                />
              )}

              {isTerisi ? (
                <>
                  <polygon points={poinStr([b1, b2, t2, t1])} fill="#B8AFA0" stroke="#2E2B27" strokeWidth="0.9" />
                  <polygon points={poinStr([b0, b3, t3, t0])} fill="#CCC3B4" stroke="#2E2B27" strokeWidth="0.9" />
                  <polygon points={poinStr([b3, b2, t2, t3])} fill="#E2DACD" stroke="#2E2B27" strokeWidth="0.9" />
                  {tpl.includes('tenda') ? (
                    <>
                      <polygon points={poinStr([t0, t1, puncak])} fill={atap} opacity="0.8" />
                      <polygon points={poinStr([t1, t2, puncak])} fill={atap} opacity="0.72" />
                      <polygon points={poinStr([t3, t0, puncak])} fill={atap} opacity="0.88" />
                      <polygon points={poinStr([t2, t3, puncak])} fill={atap} />
                    </>
                  ) : (
                    <polygon points={poinStr([t0, t1, t2, t3])} fill={atap} stroke="#131312" strokeWidth="0.9" />
                  )}
                </>
              ) : (
                <>
                  <polygon points={poinStr([b0, b1, b2, b3])} fill={fillTop} opacity="0.45" />
                  <polygon
                    points={poinStr([b1, b2, t2, t1])}
                    fill={fillLeft}
                    stroke={stroke}
                    strokeOpacity="0.65"
                    strokeWidth={aktif ? 1.8 : 1}
                  />
                  <polygon
                    points={poinStr([b0, b3, t3, t0])}
                    fill={fillLeft}
                    stroke={stroke}
                    strokeWidth={aktif ? 2 : 1.1}
                  />
                  <polygon
                    points={poinStr([b3, b2, t2, t3])}
                    fill={fillFront}
                    stroke={stroke}
                    strokeWidth={aktif ? 2 : 1.1}
                  />
                  <polygon
                    points={poinStr([t0, t1, t2, t3])}
                    fill={fillTop}
                    stroke={stroke}
                    strokeWidth={aktif || diHover ? 2.2 : 1.25}
                  />
                </>
              )}

              {aktif && (
                <line
                  x1={atapTengah[0]}
                  y1={atapTengah[1]}
                  x2={labelPos[0]}
                  y2={labelPos[1] + 8}
                  stroke="#E5D5BC"
                  strokeOpacity="0.75"
                  strokeWidth="1.2"
                />
              )}

              <g transform={`translate(${labelPos[0].toFixed(1)}, ${labelPos[1].toFixed(1)})`}>
                <rect
                  x={aktif ? -18 : -15}
                  y="-9.5"
                  width={aktif ? 36 : 30}
                  height="18"
                  rx="9"
                  fill={aktif ? '#E5D5BC' : '#131312'}
                  stroke={aktif ? '#E5D5BC' : stroke}
                  strokeWidth={aktif || diHover ? '1.4' : '1'}
                />
                <text
                  x="0"
                  y="3"
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="800"
                  fill={aktif ? '#131312' : '#F2EEE7'}
                >
                  {b.code}
                </text>
              </g>
            </g>
          )
        })}

        {/* Gerbang Pintu Masuk */}
        <g>
          <line
            x1={tiangKiriBawah[0]}
            y1={tiangKiriBawah[1]}
            x2={tiangKiriAtas[0]}
            y2={tiangKiriAtas[1]}
            stroke="#C9A97A"
            strokeWidth={5 * zoom}
            strokeLinecap="round"
          />
          <line
            x1={tiangKananBawah[0]}
            y1={tiangKananBawah[1]}
            x2={tiangKananAtas[0]}
            y2={tiangKananAtas[1]}
            stroke="#C9A97A"
            strokeWidth={5 * zoom}
            strokeLinecap="round"
          />
          <line
            x1={tiangKiriAtas[0]}
            y1={tiangKiriAtas[1]}
            x2={tiangKananAtas[0]}
            y2={tiangKananAtas[1]}
            stroke="#E5D5BC"
            strokeWidth={3.5 * zoom}
            strokeLinecap="round"
          />
          <g transform={`translate(${posLabelMasuk[0].toFixed(1)}, ${(posLabelMasuk[1] - 4).toFixed(1)})`}>
            <rect x="-26" y="-8" width="52" height="15" rx="7.5" fill="#131312" stroke="#C9A97A" strokeWidth="1" />
            <text x="0" y="2.5" textAnchor="middle" fontSize="7.5" fontWeight="800" letterSpacing="1.2" fill="#E5D5BC">
              MASUK
            </text>
          </g>
        </g>
      </svg>

      {/* Legenda bawah + Kontrol Sudut & Zoom */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-[#11100F] px-4 py-2.5 text-xs text-ink-2">
        <Legenda tampilkanDitutup={tampilkanDitutup} />
        <div className="flex items-center gap-1">
          {sudahDiubah && (
            <button
              type="button"
              onClick={() => {
                setRotasi(-32)
                setZoom(1)
              }}
              className="cb-press mr-1 h-7 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-semibold text-ink-2 hover:border-primary/40 hover:text-ink"
            >
              Reset sudut
            </button>
          )}
          <button
            type="button"
            disabled={zoom <= 0.75}
            onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.12).toFixed(2)))}
            aria-label="Perkecil 3D"
            className="cb-press grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface hover:border-primary/40 hover:text-ink disabled:opacity-40"
          >
            <Icon name="minus" size={13} />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            title="Reset zoom 3D"
            className="cb-press h-7 min-w-[46px] rounded-lg border border-line bg-surface px-2 text-[11px] font-semibold text-ink-2 tabular-nums hover:border-primary/40 hover:text-ink"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            disabled={zoom >= 1.35}
            onClick={() => setZoom((z) => Math.min(1.35, +(z + 0.12).toFixed(2)))}
            aria-label="Perbesar 3D"
            className="cb-press grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface hover:border-primary/40 hover:text-ink disabled:opacity-40"
          >
            <Icon name="plus" size={13} />
          </button>
        </div>
      </div>
    </div>
  )
}
