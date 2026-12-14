import Link from 'next/link'
import { useMemo, useState } from 'react'
import Layout from '@/components/Layout'
import KartuAcara, { rentangTanggal } from '@/components/KartuAcara'
import Denah, { Denah3D, formatUkuranBooth, posisiDeskriptif } from '@/components/Denah'
import { Badge, ButtonLink, Eyebrow, Icon, StatusBadge } from '@/components/ui'
import { createClient } from '@/lib/supabase/server'
import { rupiah, rupiahSingkat, tanggalPendek } from '@/lib/format'
import { labelFasilitas, linkWa, STATUS_BOOTH } from '@/lib/label'

const FAQ = [
  {
    tanya: 'Kapan saya harus membayar?',
    jawab:
      'Setelah Ketua menyetujui proposalmu. Instruksi transfer dan tenggatnya (2×24 jam) muncul di halaman Pengajuan Saya, dan booth ditahan untukmu sampai tenggat itu.',
  },
  {
    tanya: 'Bisa mengajukan lebih dari satu booth?',
    jawab:
      'Setiap akun tenant bisa memiliki maksimal 1 pengajuan aktif per acara supaya distribusi booth adil. Jika pengajuanmu ditolak atau ditarik, kamu bisa langsung memilih booth lain selama pendaftaran masih buka.',
  },
  {
    tanya: 'Bagaimana jika saya mundur setelah membayar?',
    jawab:
      'Sesuai ketentuan sewa yang disetujui saat pembayaran, tidak ada pengembalian dana jika tenant mengundurkan diri. Hubungi kontak resmi panitia agar status booth dapat diperbarui.',
  },
  {
    tanya: 'Bagaimana jika acaranya dibatalkan panitia?',
    jawab:
      'Jika panitia membatalkan acara, seluruh reservasi terkonfirmasi berhak mendapatkan pengembalian dana penuh (100%). Kamu cukup mengisi rekening tujuan refund di halaman Pengajuan Saya.',
  },
  {
    tanya: 'Apakah tampilan booth bisa saya atur?',
    jawab:
      'Bisa. Setelah pembayaran terverifikasi, kamu dapat memilih template (Tenda, Meja + kanopi, atau Gerobak), warna utama, logo, serta teks papan nama sampai H-1 pukul 23.59 WIB. Tampilanmu muncul langsung di denah 3D publik.',
  },
]

export async function getServerSideProps(context) {
  const supabase = createClient(context.req, context.res)
  const { data: acaraData } = await supabase
    .from('events')
    .select(
      'id, slug, name, description, location, start_date, end_date, registration_opens_at, registration_closes_at, status, map_image_path, map_width_px, map_height_px, area_width_m, area_length_m, contact_whatsapp'
    )
    .eq('status', 'published')
    .order('start_date', { ascending: true })
    .limit(6)

  const acara = acaraData ?? []
  let semuaBooth = []
  if (acara.length > 0) {
    const { data: b } = await supabase
      .from('public_booth_status')
      .select('*')
      .in('event_id', acara.map((a) => a.id))
      .order('code')
    semuaBooth = b ?? []
  }

  return { props: { acara, semuaBooth } }
}

export default function Beranda({ acara, semuaBooth }) {
  const [slugAktif, setSlugAktif] = useState(acara[0]?.slug || '')
  const acaraUtama = useMemo(
    () => acara.find((a) => a.slug === slugAktif) || acara[0] || null,
    [acara, slugAktif]
  )

  const statsPerAcara = useMemo(() => {
    const m = {}
    for (const b of semuaBooth) {
      if (!m[b.event_id]) m[b.event_id] = { total: 0, available: 0, minPrice: null }
      m[b.event_id].total += 1
      if (b.status === 'available') m[b.event_id].available += 1
      if (m[b.event_id].minPrice === null || b.price < m[b.event_id].minPrice) {
        m[b.event_id].minPrice = b.price
      }
    }
    return m
  }, [semuaBooth])

  const boothsUtama = useMemo(
    () => (acaraUtama ? semuaBooth.filter((b) => b.event_id === acaraUtama.id) : []),
    [semuaBooth, acaraUtama]
  )

  const boothAwal = useMemo(
    () => boothsUtama.find((b) => b.status === 'available') || boothsUtama[0] || null,
    [boothsUtama]
  )
  const [pilihId, setPilihId] = useState(boothAwal?.booth_id || null)
  const [tabPratinjau, setTabPratinjau] = useState('2d') // '2d' | '3d' | 'list'
  const [faqTerbuka, setFaqTerbuka] = useState(0)

  const boothDipilih = boothsUtama.find((b) => b.booth_id === pilihId) || boothAwal
  const statUtama = (acaraUtama && statsPerAcara[acaraUtama.id]) || {
    total: boothsUtama.length || 12,
    available: boothsUtama.filter((b) => b.status === 'available').length || 0,
    minPrice: boothsUtama[0]?.price || 500000,
  }
  const infoPos = boothDipilih ? posisiDeskriptif(boothDipilih, boothsUtama) : null

  return (
    <Layout tanpaPadding sembunyikanFooter>
      {/* ==================== 1. HERO EDITORIAL (D01 & M04) ==================== */}
      <section className="relative overflow-hidden border-b border-line pt-8 pb-14 sm:pt-12 sm:pb-20">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          {/* Top micro-meta */}
          <div className="flex flex-wrap items-start justify-between gap-3 text-xs">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.22em] text-primary uppercase">
                Edisi Kampus
              </p>
              <p className="mt-0.5 font-display text-lg font-extrabold tracking-wider text-ink uppercase">
                Kampus
              </p>
            </div>
            {acaraUtama && (
              <div className="text-right">
                <p className="text-[11px] font-semibold tracking-[0.18em] text-ink uppercase">
                  {rentangTanggal(acaraUtama)}
                </p>
                <p className="mt-0.5 text-xs text-muted">{acaraUtama.location}</p>
              </div>
            )}
          </div>

          {/* Giant Display Wordmark BAZAR + Isometric Cluster */}
          <div className="relative mt-2 sm:mt-4">
            <div
              aria-hidden="true"
              className="pointer-events-none text-center font-display text-[21vw] leading-[0.86] font-extrabold tracking-[-0.04em] text-primary select-none xl:text-[268px]"
            >
              BAZAR
            </div>

            {acaraUtama && (
              <div className="pointer-events-none absolute top-3 right-4 hidden h-24 w-24 -rotate-12 flex-col items-center justify-center rounded-full border border-[#131312]/25 bg-[#F2EEE7] px-2.5 text-center shadow-xl md:flex lg:right-20 lg:top-6 lg:h-28 lg:w-28">
                <span className="font-display text-[10px] leading-tight font-extrabold tracking-wider text-[#131312] uppercase">
                  Daftar Buka
                </span>
                <span className="mt-0.5 text-[10px] leading-tight text-[#5C574F]">
                  tutup {tanggalPendek(acaraUtama.registration_closes_at)}
                </span>
              </div>
            )}

            {/* Isometric 3D Booth Cluster Centerpiece */}
            <div className="relative mx-auto -mt-5 max-w-2xl sm:-mt-12 lg:-mt-16">
              <svg
                viewBox="0 0 680 310"
                className="h-auto w-full drop-shadow-[0_24px_45px_rgba(0,0,0,0.65)]"
                aria-hidden="true"
              >
                {/* Isometric Ground */}
                <polygon
                  points="340,24 615,155 340,292 65,155"
                  fill="#151412"
                  stroke="#C9A97A"
                  strokeOpacity="0.55"
                  strokeWidth="1.5"
                />
                {/* Stage */}
                <polygon points="392,70 526,134 500,149 366,85" fill="#E5D5BC" />
                <polygon points="366,85 500,149 500,160 366,96" fill="#B8A07A" />
                <polygon points="526,134 500,149 500,160 526,145" fill="#9A8360" />

                {/* Isometric Booth Cubes */}
                {[
                  { cx: 292, cy: 96, warna: '#5C574F', atap: '#3E3A35' },
                  { cx: 334, cy: 116, warna: '#1B2A24', atap: '#9FD8C0', glass: true },
                  { cx: 376, cy: 136, warna: '#2A2620', atap: '#E5D5BC', glass: true, label: boothAwal?.code || 'A3' },
                  { cx: 418, cy: 156, warna: '#2E1F24', atap: '#D98FA3', glass: true },
                  { cx: 460, cy: 176, warna: '#DDD5C8', atap: '#8F6D3F' },
                  { cx: 502, cy: 196, warna: '#1B2A24', atap: '#9FD8C0', glass: true },

                  { cx: 238, cy: 124, warna: '#1B2A24', atap: '#9FD8C0', glass: true },
                  { cx: 280, cy: 144, warna: '#DDD5C8', atap: '#8B3A3A' },
                  { cx: 322, cy: 164, warna: '#5C574F', atap: '#3E3A35' },
                  { cx: 364, cy: 184, warna: '#2E1F24', atap: '#D98FA3', glass: true },
                  { cx: 406, cy: 204, warna: '#1B2A24', atap: '#9FD8C0', glass: true },
                  { cx: 448, cy: 224, warna: '#DDD5C8', atap: '#8F6D3F' },

                  { cx: 184, cy: 152, warna: '#DDD5C8', atap: '#3B4D6B' },
                  { cx: 226, cy: 172, warna: '#2E1F24', atap: '#D98FA3', glass: true },
                  { cx: 268, cy: 192, warna: '#1B2A24', atap: '#9FD8C0', glass: true },
                  { cx: 310, cy: 212, warna: '#DDD5C8', atap: '#8B3A3A' },
                  { cx: 352, cy: 232, warna: '#1B2A24', atap: '#9FD8C0', glass: true },
                  { cx: 394, cy: 252, warna: '#2E1F24', atap: '#D98FA3', glass: true },
                ].map((k, idx) => {
                  const { cx, cy } = k
                  return (
                    <g key={idx}>
                      {/* Left face */}
                      <polygon
                        points={`${cx - 18},${cy} ${cx},${cy + 9} ${cx},${cy + 25} ${cx - 18},${cy + 16}`}
                        fill={k.glass ? k.atap : '#CFC7B9'}
                        fillOpacity={k.glass ? '0.68' : '1'}
                      />
                      {/* Right face */}
                      <polygon
                        points={`${cx + 18},${cy} ${cx},${cy + 9} ${cx},${cy + 25} ${cx + 18},${cy + 16}`}
                        fill={k.glass ? k.atap : '#B8AFA0'}
                        fillOpacity={k.glass ? '0.48' : '1'}
                      />
                      {/* Top / Roof */}
                      <polygon
                        points={`${cx},${cy - 9} ${cx + 18},${cy} ${cx},${cy + 9} ${cx - 18},${cy}`}
                        fill={k.atap}
                        fillOpacity={k.glass ? '0.88' : '1'}
                      />
                      {k.label && (
                        <g transform={`translate(${cx}, ${cy - 24})`}>
                          <rect x="-46" y="-13" width="92" height="22" rx="7" fill="#131312" stroke="#E5D5BC" strokeWidth="1" />
                          <text x="0" y="2" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#F2EEE7">
                            {k.label} · Tersedia
                          </text>
                        </g>
                      )}
                    </g>
                  )
                })}
              </svg>
            </div>
          </div>

          {/* Bottom Hero Row: Tagline + Pill Event Selector + 3 Key Metrics */}
          <div className="mt-6 grid items-end gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-6">
              <h1 className="max-w-md font-display text-2xl leading-tight font-extrabold text-ink sm:text-3xl">
                Sewa booth bazar kampus, pilih langsung dari denah.
              </h1>

              {/* Pill Event Selector Bar (D01 & M04) */}
              <div className="flex max-w-md items-center justify-between gap-2 rounded-full border border-line bg-surface p-1.5 pl-5 shadow-lg">
                <div className="min-w-0 flex-1">
                  <span className="block text-[9px] font-semibold tracking-[0.2em] text-muted uppercase">
                    Acara
                  </span>
                  {acara.length > 0 ? (
                    <select
                      aria-label="Pilih acara"
                      value={acaraUtama?.slug || ''}
                      onChange={(e) => {
                        setSlugAktif(e.target.value)
                        setPilihId(null)
                      }}
                      className="w-full truncate bg-transparent text-xs font-bold text-ink outline-none sm:text-sm"
                    >
                      {acara.map((a) => (
                        <option key={a.id} value={a.slug} className="bg-surface text-ink">
                          {a.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs font-semibold text-ink-2">Pilih dari daftar acara</span>
                  )}
                </div>
                <ButtonLink
                  href={acaraUtama ? `/acara/${acaraUtama.slug}` : '/acara'}
                  size="pill"
                  className="shrink-0 text-xs font-bold uppercase tracking-wider"
                >
                  Lihat denah →
                </ButtonLink>
              </div>
            </div>

            {/* 3 Metrics */}
            <div className="grid grid-cols-3 divide-x divide-line lg:col-span-6">
              <div className="pr-4 lg:pl-6">
                <p className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
                  {statUtama.total}
                </p>
                <p className="mt-0.5 text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">
                  Booth
                </p>
              </div>
              <div className="px-4 lg:px-6">
                <p className="font-display text-2xl font-extrabold text-primary sm:text-3xl">
                  {statUtama.available}
                </p>
                <p className="mt-0.5 text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">
                  Tersedia
                </p>
              </div>
              <div className="pl-4 lg:pl-6">
                <p className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
                  {rupiahSingkat(statUtama.minPrice || 500000)}
                </p>
                <p className="mt-0.5 text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">
                  Mulai dari
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 2. PITA MARQUEE ACARA ==================== */}
      <div className="overflow-hidden border-b border-line bg-[#10100F] py-3.5" aria-hidden="true">
        <div className="cb-marquee flex w-max items-center gap-10 whitespace-nowrap font-display text-xl font-extrabold tracking-wider uppercase sm:text-2xl">
          {[0, 1].map((putaran) => (
            <div key={putaran} className="flex items-center gap-10">
              <span className="text-ink">Bazar Kampus</span>
              <span className="text-primary">✦</span>
              <span className="text-transparent [-webkit-text-stroke:1px_#6F6A62]">Festival Kuliner</span>
              <span className="text-primary">✦</span>
              <span className="text-ink">Pasar Seni Mahasiswa</span>
              <span className="text-primary">✦</span>
              <span className="text-transparent [-webkit-text-stroke:1px_#6F6A62]">Pekan Wirausaha</span>
              <span className="text-primary">✦</span>
            </div>
          ))}
        </div>
      </div>

      {/* ==================== 3. TENTANG CAMPUSBOOTH ==================== */}
      <section className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Eyebrow>Tentang</Eyebrow>
            <p className="mt-3 max-w-xs text-xs leading-relaxed text-muted">
              Dibuat untuk Ketua Acara, panitia, dan tenant usaha mahasiswa di kampus.
            </p>
          </div>
          <div className="space-y-10 lg:col-span-8">
            <p className="font-display text-2xl leading-[1.3] font-bold text-ink-2 sm:text-3xl">
              Tidak ada lagi denah lewat chat, rekap di spreadsheet, atau booth yang dipesan dua orang.{' '}
              <span className="text-ink">Satu denah, satu antrean, satu surat konfirmasi.</span>
            </p>
            <div className="grid grid-cols-2 gap-6 border-t border-line pt-6 sm:grid-cols-4">
              <div>
                <p className="font-display text-2xl font-extrabold text-ink">{Math.max(acara.length, 4)}</p>
                <p className="mt-1 text-xs text-muted">acara terdaftar</p>
              </div>
              <div>
                <p className="font-display text-2xl font-extrabold text-ink">Realtime</p>
                <p className="mt-1 text-xs text-muted">warna denah otomatis</p>
              </div>
              <div>
                <p className="font-display text-2xl font-extrabold text-ink">2×24 jam</p>
                <p className="mt-1 text-xs text-muted">tenggat pembayaran jelas</p>
              </div>
              <div>
                <p className="font-display text-2xl font-extrabold text-primary">0</p>
                <p className="mt-1 text-xs text-muted">booth bentrok</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 4. PRATINJAU DENAH INTERAKTIF (D01) ==================== */}
      {acaraUtama && boothsUtama.length > 0 && (
        <section className="border-y border-line bg-[#111110] py-16 sm:py-24">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <Eyebrow>Denah</Eyebrow>
                <h2 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
                  Lihat lapakmu sebelum memilihnya.
                </h2>
              </div>
              <div className="inline-flex rounded-full border border-line bg-surface p-1">
                {[
                  { id: '2d', label: 'Denah 2D' },
                  { id: '3d', label: 'Tampilan 3D' },
                  { id: 'list', label: 'Daftar booth' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTabPratinjau(t.id)}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                      tabPratinjau === t.id ? 'bg-primary text-[#131312]' : 'text-ink-2 hover:text-ink'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid items-start gap-6 lg:grid-cols-12">
              <div className="lg:col-span-8">
                {tabPratinjau === '2d' && (
                  <Denah
                    acara={acaraUtama}
                    booths={boothsUtama}
                    dipilih={boothDipilih?.booth_id}
                    onPilih={(b) => setPilihId(b.booth_id)}
                  />
                )}
                {tabPratinjau === '3d' && (
                  <Denah3D
                    acara={acaraUtama}
                    booths={boothsUtama}
                    dipilih={boothDipilih?.booth_id}
                    onPilih={(b) => setPilihId(b.booth_id)}
                  />
                )}
                {tabPratinjau === 'list' && (
                  <div className="grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-2">
                    {boothsUtama.map((b) => (
                      <button
                        key={b.booth_id}
                        type="button"
                        onClick={() => setPilihId(b.booth_id)}
                        className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition ${
                          boothDipilih?.booth_id === b.booth_id
                            ? 'border-primary bg-primary-soft'
                            : 'border-line bg-[#161513] hover:border-primary/40'
                        }`}
                      >
                        <div>
                          <p className="font-display text-sm font-bold text-ink">
                            Booth {b.code} · <span className="font-normal text-ink-2">{formatUkuranBooth(b)}</span>
                          </p>
                          <p className="mt-0.5 text-xs text-muted">{rupiah(b.price)}</p>
                        </div>
                        <StatusBadge peta={STATUS_BOOTH} status={b.status} />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Kartu putih/gading kontras di kanan seperti D01 */}
              {boothDipilih && (
                <div className="rounded-3xl bg-[#F4EFE6] p-6 text-[#1A1816] shadow-2xl lg:col-span-4">
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-display text-4xl font-extrabold">{boothDipilih.code}</span>
                    <StatusBadge peta={STATUS_BOOTH} status={boothDipilih.status} />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#5C574F]">
                    {infoPos?.ringkas}. {acaraUtama.name} · {acaraUtama.location}.
                  </p>

                  <dl className="mt-5 divide-y divide-[#DDD5C8] border-y border-[#DDD5C8] text-xs">
                    <div className="flex justify-between py-2.5">
                      <dt className="text-[#6E675C]">Ukuran</dt>
                      <dd className="font-semibold">{formatUkuranBooth(boothDipilih)}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-2.5">
                      <dt className="text-[#6E675C]">Fasilitas</dt>
                      <dd className="text-right font-semibold">
                        {boothDipilih.facilities?.length
                          ? boothDipilih.facilities.map(labelFasilitas).join(', ')
                          : 'Standar bazar'}
                      </dd>
                    </div>
                    {infoPos?.tetangga?.length > 0 && (
                      <div className="flex justify-between gap-4 py-2.5">
                        <dt className="text-[#6E675C]">Tetangga</dt>
                        <dd className="text-right font-semibold">
                          {infoPos.tetangga
                            .map((t) => `${t.code} ${STATUS_BOOTH[t.status]?.label?.toLowerCase() || ''}`)
                            .join(' · ')}
                        </dd>
                      </div>
                    )}
                  </dl>

                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="font-display text-2xl font-extrabold">{rupiah(boothDipilih.price)}</span>
                    <span className="text-xs text-[#6E675C]">/ acara</span>
                  </div>

                  <Link
                    href={
                      boothDipilih.status === 'available'
                        ? `/acara/${acaraUtama.slug}/ajukan?booth=${boothDipilih.booth_id}`
                        : `/acara/${acaraUtama.slug}`
                    }
                    className="mt-4 flex h-11 w-full items-center justify-center rounded-full bg-[#131312] px-5 text-xs font-bold tracking-wider text-[#F2EEE7] uppercase transition hover:bg-[#2A2620]"
                  >
                    {boothDipilih.status === 'available'
                      ? `Ajukan Booth ${boothDipilih.code}`
                      : 'Buka Denah Lengkap'}
                  </Link>
                  <p className="mt-2.5 text-center text-[11px] text-[#6E675C]">
                    Bayar setelah proposal disetujui. Tidak ada biaya pendaftaran.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================== 5. DAFTAR ACARA AKTIF ==================== */}
      <section className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Eyebrow>Acara</Eyebrow>
            <h2 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
              Sedang membuka pendaftaran.
            </h2>
          </div>
          <ButtonLink href="/acara" varian="secondary" size="pill">
            Lihat semua acara →
          </ButtonLink>
        </div>

        {acara.length === 0 ? (
          <div className="rounded-3xl border border-line bg-surface p-10 text-center text-sm text-muted">
            Belum ada acara yang sedang diterbitkan saat ini.
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {acara.slice(0, 3).map((a, idx) => (
              <KartuAcara key={a.id} a={a} index={idx} stats={statsPerAcara[a.id]} />
            ))}
          </div>
        )}
      </section>

      {/* ==================== 6. CARA MENYEWA (4 LANGKAH) ==================== */}
      <section id="cara-menyewa" className="border-t border-line py-16 sm:py-24">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Eyebrow>Cara menyewa</Eyebrow>
              <h2 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
                Empat langkah, satu alur jelas.
              </h2>
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-muted">
              Semua perubahan status tercatat otomatis dan bisa dipantau dari Pengajuan Saya.
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                no: '01',
                judul: 'Pilih booth',
                ket: 'Klik booth hijau di denah 2D atau 3D, cek ukuran, fasilitas, dan tetangganya.',
              },
              {
                no: '02',
                judul: 'Kirim proposal',
                ket: 'Isi profil singkat usahamu dan unggah proposal PDF maksimal 5 MB.',
              },
              {
                no: '03',
                judul: 'Bayar setelah disetujui',
                ket: 'Tagihan muncul dengan tenggat 2×24 jam. Transfer lalu unggah bukti bayar.',
              },
              {
                no: '04',
                judul: 'Terima surat resmi',
                ket: 'Surat konfirmasi ber-QR terkirim ke email dan siap diatur tampilan booth-nya.',
              },
            ].map((l) => (
              <div key={l.no} className="space-y-3 border-t border-line pt-5">
                <span className="font-display text-4xl font-extrabold text-transparent [-webkit-text-stroke:1.2px_#938D83]">
                  {l.no}
                </span>
                <h3 className="font-display text-lg font-bold text-ink">{l.judul}</h3>
                <p className="text-xs leading-relaxed text-ink-2">{l.ket}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== 7. BAND CREAM UNTUK PANITIA (D01) ==================== */}
      <section className="bg-[#EFE8DB] py-16 text-[#1A1816] sm:py-24">
        <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="space-y-5 lg:col-span-5">
            <span className="text-[11px] font-bold tracking-[0.22em] text-[#8C7A57] uppercase">
              Untuk Panitia
            </span>
            <h2 className="font-display text-3xl leading-tight font-extrabold sm:text-4xl">
              Kelola satu bazar dari satu layar.
            </h2>
            <p className="text-sm leading-relaxed text-[#4A463F]">
              Gambar denah dari foto lahan, tinjau proposal, verifikasi bukti transfer, dan terbitkan surat otomatis. Izin bisa dibagi per anggota panitia.
            </p>
            <ul className="space-y-2.5 border-t border-[#D6CCBC] pt-4 text-xs font-medium text-[#2E2A24]">
              <li className="flex items-center gap-2">— Editor denah dengan proteksi booth bertumpuk</li>
              <li className="flex items-center gap-2">— Antrean review otomatis menolak pengaju lain saat booth disetujui</li>
              <li className="flex items-center gap-2">— Refund tercatat rapi jika acara dibatalkan</li>
            </ul>
            <Link
              href="/masuk"
              className="inline-flex h-11 items-center justify-center rounded-full bg-[#131312] px-6 text-xs font-bold tracking-wider text-[#F2EEE7] uppercase transition hover:bg-[#2A2620]"
            >
              Masuk Akun Panitia
            </Link>
          </div>

          {/* Mini Dashboard Mockup */}
          <div className="rounded-3xl border border-[#2E2B27] bg-[#161513] p-5 text-ink shadow-2xl lg:col-span-7">
            <div className="flex items-center justify-between border-b border-line pb-3.5">
              <span className="font-display text-sm font-bold">{acaraUtama?.name || 'Bazar Kampus 2027'}</span>
              <Badge warna="gold">Ketua Acara</Badge>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-surface p-3.5">
                <p className="font-display text-2xl font-extrabold text-ink">3</p>
                <p className="text-[11px] text-muted">menunggu review</p>
              </div>
              <div className="rounded-xl bg-surface p-3.5">
                <p className="font-display text-2xl font-extrabold text-tersedia">2</p>
                <p className="text-[11px] text-muted">bukti dicek</p>
              </div>
              <div className="rounded-xl bg-surface p-3.5">
                <p className="font-display text-2xl font-extrabold text-primary">Lunas</p>
                <p className="text-[11px] text-muted">surat otomatis</p>
              </div>
            </div>
            <div className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface text-xs">
              {[
                { kode: 'A1', nama: 'Es Kopi Rindu', st: 'Terkonfirmasi', w: 'tersedia' },
                { kode: 'B1', nama: 'Rajut Maya', st: 'Sedang Diverifikasi', w: 'info' },
                { kode: 'A3', nama: 'Thai Tea Putri', st: 'Menunggu Review', w: 'info' },
              ].map((baris) => (
                <div key={baris.kode} className="flex items-center justify-between px-4 py-2.5">
                  <span>
                    <b className="mr-2 font-display text-primary">{baris.kode}</b>
                    {baris.nama}
                  </span>
                  <Badge warna={baris.w}>{baris.st}</Badge>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 8. FAQ & BANTUAN ==================== */}
      <section id="bantuan" className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <Eyebrow>Pertanyaan</Eyebrow>
            <h2 className="font-display text-3xl font-extrabold text-ink">
              Yang sering ditanyakan tenant.
            </h2>
            <p className="text-sm text-ink-2">
              Belum terjawab? Hubungi kontak resmi panitia di halaman acara.
            </p>
            {acaraUtama?.contact_whatsapp ? (
              <a
                href={linkWa(acaraUtama.contact_whatsapp)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-line bg-surface px-5 text-xs font-semibold text-ink hover:border-primary/50"
              >
                <Icon name="chat" size={14} /> Hubungi Panitia
              </a>
            ) : (
              <ButtonLink href="/acara" varian="secondary" size="pill">
                Lihat Kontak Acara
              </ButtonLink>
            )}
          </div>

          <div className="divide-y divide-line border-y border-line lg:col-span-8">
            {FAQ.map((item, idx) => {
              const buka = faqTerbuka === idx
              return (
                <div key={item.tanya} className="py-4">
                  <button
                    type="button"
                    onClick={() => setFaqTerbuka(buka ? -1 : idx)}
                    aria-expanded={buka}
                    className="flex w-full items-center justify-between gap-4 text-left"
                  >
                    <span className="font-display text-base font-bold text-ink">{item.tanya}</span>
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border transition ${
                        buka
                          ? 'border-primary bg-primary text-[#131312]'
                          : 'border-line bg-surface text-ink-2'
                      }`}
                    >
                      <Icon name={buka ? 'minus' : 'plus'} size={13} />
                    </span>
                  </button>
                  {buka && (
                    <p className="mt-3 pr-8 text-sm leading-relaxed text-ink-2">{item.jawab}</p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* ==================== 9. CTA BAWAH & FOOTER WORDMARK (D01) ==================== */}
      <section className="border-t border-line bg-[#10100F] pt-16 pb-20 text-center md:pb-8">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <p className="text-[11px] font-semibold tracking-[0.22em] text-muted uppercase">
            {acaraUtama ? `${acaraUtama.name} · Pendaftaran dibuka` : 'CampusBooth'}
          </p>
          <h2 className="mx-auto mt-3 max-w-xl font-display text-3xl font-extrabold text-ink sm:text-5xl">
            Lapak terbaik selalu diambil duluan.
          </h2>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <ButtonLink href={acaraUtama ? `/acara/${acaraUtama.slug}` : '/acara'} size="pill">
              Lihat Denah
            </ButtonLink>
            <ButtonLink href="/daftar" varian="secondary" size="pill">
              Buat Akun
            </ButtonLink>
          </div>

          <div className="mt-16 flex flex-col items-center justify-between gap-4 border-t border-line pt-6 text-xs text-muted sm:flex-row">
            <p>© 2027 CampusBooth · Capstone Client Side Programming</p>
            <div className="flex flex-wrap items-center gap-5">
              <Link href="/acara" className="hover:text-ink">Acara</Link>
              <Link href="/verifikasi" className="hover:text-ink">Cek surat</Link>
              <Link href="/#bantuan" className="hover:text-ink">Bantuan</Link>
              <Link href="/masuk" className="hover:text-ink">Masuk panitia</Link>
            </div>
          </div>

          <div
            aria-hidden="true"
            className="mt-8 overflow-hidden text-center font-display text-[11vw] leading-none font-extrabold tracking-tight text-[#1E1D1A] uppercase select-none xl:text-[148px]"
          >
            CAMPUSBOOTH
          </div>
        </div>
      </section>
    </Layout>
  )
}
