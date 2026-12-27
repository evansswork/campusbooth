import Link from 'next/link'
import { Badge, Icon, StatusBadge } from '@/components/ui'
import { rupiahSingkat, tanggalPendek } from '@/lib/format'
import { STATUS_ACARA } from '@/lib/label'

export function statusPendaftaran(a, now = Date.now()) {
  if (!a || a.status !== 'published') return null
  if (now < new Date(a.registration_opens_at)) {
    return { label: 'Segera', detail: 'Pendaftaran belum dibuka', warna: 'info', buka: false }
  }
  if (now > new Date(a.registration_closes_at)) {
    return { label: 'Tutup', detail: 'Pendaftaran ditutup', warna: 'terisi', buka: false }
  }
  return { label: 'Buka', detail: 'Pendaftaran buka', warna: 'tersedia', buka: true }
}

// Booth yang dibuka lagi setelah tenant mundur tetap menerima pengajuan sampai batasnya,
// walaupun pendaftaran acara sudah tutup.
export const slotDibukaLagi = (b) => Boolean(b?.reopened_until && new Date(b.reopened_until) > new Date())

export const bolehDiajukan = (a, b) =>
  a?.status === 'published' && b?.status === 'available' && Boolean(statusPendaftaran(a)?.buka || slotDibukaLagi(b))

export const rentangTanggal = (a) => {
  if (!a?.start_date) return ''
  return a.end_date && a.end_date !== a.start_date
    ? `${tanggalPendek(a.start_date)} – ${tanggalPendek(a.end_date)}`
    : tanggalPendek(a.start_date)
}

const TEMA_KARTU = [
  'from-[#3B3328] via-[#24201B] to-[#1A1917]',
  'from-[#1F3530] via-[#1A2523] to-[#181918]',
  'from-[#35222B] via-[#241B20] to-[#191818]',
]

export default function KartuAcara({ a, index = 0, stats }) {
  const daftar = statusPendaftaran(a)
  const gradien = TEMA_KARTU[index % TEMA_KARTU.length]
  const totalBooth = stats?.total ?? a.total_booths ?? null
  const tersedia = stats?.available ?? a.available_booths ?? null
  const mulaiHarga = stats?.minPrice ?? a.min_price ?? null

  return (
    <Link
      href={`/acara/${a.slug}`}
      className="group block h-full rounded-3xl"
    >
      <div
        className={`relative flex h-full min-h-[284px] flex-col justify-between overflow-hidden rounded-3xl border border-line bg-gradient-to-br ${gradien} p-6 transition-[transform,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1.5 group-hover:border-primary/50 group-hover:shadow-[0_20px_44px_-12px_rgba(0,0,0,0.6)] group-active:translate-y-0 group-active:scale-[0.99]`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-48 w-48 rounded-full bg-primary/10 opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
        />
      {/* Top meta row */}
      <div className="flex items-start justify-between gap-3">
        <span className="text-[11px] font-semibold tracking-[0.18em] text-ink-2 uppercase">
          {rentangTanggal(a)}
        </span>
        {daftar ? (
          <Badge warna={daftar.warna}>{daftar.label}</Badge>
        ) : (
          <StatusBadge peta={STATUS_ACARA} status={a.status} />
        )}
      </div>

      {/* Title & description (tinggi deskripsi 2 baris dikunci agar ukuran kartu selalu seragam di tiap tab) */}
      <div className="my-5">
        <h3 className="line-clamp-1 font-display text-2xl font-extrabold text-ink transition-colors duration-300 group-hover:text-primary">
          {a.name}
        </h3>
        <p className="mt-2 min-h-[2.85rem] line-clamp-2 text-sm leading-relaxed text-ink-2">
          {a.description || ''}
        </p>
      </div>

      {/* Footer stats */}
      <div className="space-y-2.5 border-t border-white/10 pt-3.5 text-xs">
        <div className="flex items-center justify-between gap-2 text-ink-2">
          <span className="inline-flex items-center gap-1.5 truncate">
            <Icon name="pin" size={13} className="text-primary" />
            <span className="truncate">{a.location}</span>
          </span>
          <Icon name="chevron" size={15} className="text-muted transition duration-300 group-hover:translate-x-1 group-hover:text-primary" />
        </div>
        {(totalBooth != null || mulaiHarga != null) && (
          <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
            <span className="text-muted">
              {totalBooth != null
                ? `${tersedia ?? 0} dari ${totalBooth} booth tersedia`
                : 'Lihat ketersediaan di denah'}
            </span>
            {mulaiHarga != null && (
              <span className="font-display font-bold text-ink">
                mulai {rupiahSingkat(mulaiHarga)}
              </span>
            )}
          </div>
        )}
      </div>
      </div>
    </Link>
  )
}
