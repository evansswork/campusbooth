import Link from 'next/link'
import { useMemo, useState } from 'react'
import Layout from '@/components/Layout'
import KartuAcara from '@/components/KartuAcara'
import HeroBeranda from '@/components/HeroBeranda'
import Denah, { Denah3D, formatUkuranBooth, posisiDeskriptif } from '@/components/Denah'
import { Badge, BoothChip, ButtonLink, Eyebrow, Icon, Reveal, SegmentedTabs, StatusBadge } from '@/components/ui'
import { createClient } from '@/lib/supabase/server'
import { rupiah } from '@/lib/format'
import { labelFasilitas, linkWa, STATUS_BOOTH } from '@/lib/label'
import { hexWarnaBooth } from '@/lib/palet'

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
  const [filterDenah, setFilterDenah] = useState('all') // 'all' | 'available' | 'booked' | 'filled'
  const [faqTerbuka, setFaqTerbuka] = useState(0)

  const ringkasanBooth = useMemo(() => {
    const r = { available: 0, booked: 0, filled: 0 }
    for (const b of boothsUtama) {
      if (b.status === 'available') r.available += 1
      else if (b.status === 'booked') r.booked += 1
      else r.filled += 1
    }
    return r
  }, [boothsUtama])

  const cocokDenah = useMemo(() => {
    if (filterDenah === 'all') return null
    const s = new Set()
    for (const b of boothsUtama) {
      if (filterDenah === 'available' && b.status === 'available') s.add(b.booth_id)
      else if (filterDenah === 'booked' && b.status === 'booked') s.add(b.booth_id)
      else if (filterDenah === 'filled' && ['filled', 'closed'].includes(b.status)) s.add(b.booth_id)
    }
    return s
  }, [boothsUtama, filterDenah])

  const boothDipilih = boothsUtama.find((b) => b.booth_id === pilihId) || boothAwal
  const statUtama = (acaraUtama && statsPerAcara[acaraUtama.id]) || {
    total: boothsUtama.length || 12,
    available: boothsUtama.filter((b) => b.status === 'available').length || 0,
    minPrice: boothsUtama[0]?.price || 500000,
  }
  const infoPos = boothDipilih ? posisiDeskriptif(boothDipilih, boothsUtama) : null

  return (
    <Layout tanpaPadding sembunyikanFooter>
      {/* ==================== 1. HERO ==================== */}
      <HeroBeranda
        acara={acara}
        acaraUtama={acaraUtama}
        statUtama={statUtama}
        boothSorot={boothAwal?.status === 'available' ? boothAwal : null}
        onGantiAcara={(slug) => {
          setSlugAktif(slug)
          setPilihId(null)
          setFilterDenah('all')
        }}
      />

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
        <Reveal className="grid gap-8 lg:grid-cols-12">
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
        </Reveal>
      </section>

      {/* ==================== 4. PRATINJAU DENAH INTERAKTIF (D01) ==================== */}
      {acaraUtama && boothsUtama.length > 0 && (
        <section className="relative overflow-hidden border-y border-line bg-[#111110] py-16 sm:py-24">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[720px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(229,213,188,0.08),transparent_70%)]"
          />
          <div className="relative mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <Reveal className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <Eyebrow>Denah Interaktif</Eyebrow>
                <h2 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
                  Lihat lapakmu sebelum memilihnya.
                </h2>
                <p className="mt-2 max-w-xl text-sm text-ink-2">
                  Klik petak di denah 2D atau putar proyeksi 3D untuk mengecek posisi, ukuran, fasilitas, serta tetangga di kanan-kirinya.
                </p>
              </div>
              <SegmentedTabs
                value={tabPratinjau}
                onChange={setTabPratinjau}
                tabs={[
                  { id: '2d', label: 'Denah 2D' },
                  { id: '3d', label: 'Tampilan 3D' },
                  { id: 'list', label: 'Daftar booth' },
                ]}
              />
            </Reveal>

            {/* Bar Filter Cepat Status + Tautan Layar Penuh */}
            <Reveal delay={60} className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: 'Semua', jml: boothsUtama.length, dot: null },
                  { id: 'available', label: 'Tersedia', jml: ringkasanBooth.available, dot: 'bg-tersedia' },
                  { id: 'booked', label: 'Dipesan', jml: ringkasanBooth.booked, dot: 'bg-dipesan' },
                  { id: 'filled', label: 'Terisi', jml: ringkasanBooth.filled, dot: 'bg-terisi' },
                ].map((f) => {
                  const aktif = filterDenah === f.id
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilterDenah(f.id)}
                      className={`cb-press inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                        aktif
                          ? 'border-primary/60 bg-primary-soft text-ink shadow-[0_0_0_3px_rgba(229,213,188,0.08)]'
                          : 'border-line bg-surface/80 text-ink-2 hover:border-primary/35 hover:text-ink'
                      }`}
                    >
                      {f.dot && <span className={`h-2 w-2 rounded-full ${f.dot}`} aria-hidden="true" />}
                      <span>{f.label}</span>
                      <span className={`rounded-full px-1.5 py-0.2 text-[11px] tabular-nums ${aktif ? 'bg-primary/20 text-primary' : 'text-muted'}`}>
                        {f.jml}
                      </span>
                    </button>
                  )
                })}
              </div>

              <Link
                href={`/acara/${acaraUtama.slug}${tabPratinjau === '3d' ? '?view=3d' : ''}`}
                className="group inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2 transition-colors hover:text-primary"
              >
                <span>Buka denah halaman penuh</span>
                <span className="transition-transform duration-300 group-hover:translate-x-1">→</span>
              </Link>
            </Reveal>

            <Reveal delay={120} className="grid items-stretch gap-6 lg:grid-cols-12">
              <div key={tabPratinjau} className="cb-fade-up flex flex-col lg:col-span-8" style={{ animationDuration: '450ms' }}>
                {tabPratinjau === '2d' && (
                  <Denah
                    acara={acaraUtama}
                    booths={boothsUtama}
                    dipilih={boothDipilih?.booth_id}
                    onPilih={(b) => setPilihId(b.booth_id)}
                    cocokSet={cocokDenah}
                  />
                )}
                {tabPratinjau === '3d' && (
                  <Denah3D
                    acara={acaraUtama}
                    booths={boothsUtama}
                    dipilih={boothDipilih?.booth_id}
                    onPilih={(b) => setPilihId(b.booth_id)}
                    cocokSet={cocokDenah}
                  />
                )}
                {tabPratinjau === 'list' && (
                  <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-[#141311] shadow-[0_20px_50px_-20px_rgba(0,0,0,0.7)]">
                    <div className="flex items-center justify-between border-b border-line bg-[#11100F] px-4 py-2.5 text-xs">
                      <span className="font-semibold text-ink">{acaraUtama.name} · Daftar Lapak</span>
                      <span className="text-muted">
                        {cocokDenah ? `${cocokDenah.size} cocok` : `${boothsUtama.length} total booth`}
                      </span>
                    </div>
                    <div className="grid max-h-[500px] flex-1 content-start gap-2.5 overflow-y-auto p-4 sm:grid-cols-2">
                      {(cocokDenah ? boothsUtama.filter((b) => cocokDenah.has(b.booth_id)) : boothsUtama).map((b) => {
                        const aktif = boothDipilih?.booth_id === b.booth_id
                        const ukuran = formatUkuranBooth(b)
                        return (
                          <button
                            key={b.booth_id}
                            type="button"
                            onClick={() => setPilihId(b.booth_id)}
                            className={`cb-press flex items-center gap-3 rounded-xl border p-3 text-left active:scale-[0.98] ${
                              aktif
                                ? 'border-primary bg-primary-soft shadow-[0_0_0_3px_rgba(229,213,188,0.1)]'
                                : 'border-line bg-[#181715] hover:border-primary/40 hover:bg-surface-2'
                            }`}
                          >
                            <BoothChip code={b.code} ukuran={ukuran} status={b.status} selected={aktif} className="h-12 w-14" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate font-display text-sm font-bold text-ink">
                                  {b.business_name || `Booth ${b.code}`}
                                </p>
                                <StatusBadge peta={STATUS_BOOTH} status={b.status} pendek />
                              </div>
                              <p className="mt-1 text-xs font-semibold text-primary">{rupiah(b.price)}</p>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Kartu gading detail booth terpilih di kanan — tingginya sejajar penuh dengan kotak denah */}
              {boothDipilih && (
                <div className="flex h-full flex-col justify-between rounded-2xl border border-[#E5DEC9] bg-[#F4EFE6] p-6 text-[#1A1816] shadow-[0_24px_60px_-15px_rgba(0,0,0,0.65)] sm:p-7 lg:col-span-4">
                  <div key={boothDipilih.booth_id} className="cb-fade-in">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="block text-[10px] font-bold tracking-[0.2em] text-[#8C7A57] uppercase">
                          Detail Booth
                        </span>
                        <span className="mt-1 block font-display text-4xl leading-none font-extrabold sm:text-[2.65rem]">
                          {boothDipilih.code}
                        </span>
                      </div>
                      <StatusBadge peta={STATUS_BOOTH} status={boothDipilih.status} />
                    </div>

                    <p className="mt-3 flex items-center gap-1.5 text-xs leading-relaxed text-[#5C574F]">
                      <Icon name="pin" size={13} className="text-[#8C7A57]" />
                      <span>
                        {infoPos?.ringkas} · {acaraUtama.location}
                      </span>
                    </p>

                    {boothDipilih.business_name && (
                      <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#DDD5C8] bg-[#EAE3D5] px-3.5 py-2.5 text-xs">
                        {boothDipilih.design_color && (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/15"
                            style={{ backgroundColor: hexWarnaBooth(boothDipilih.design_color) }}
                          />
                        )}
                        <span className="text-[#6E675C]">Ditempati:</span>
                        <strong className="truncate font-semibold text-[#1A1816]">{boothDipilih.business_name}</strong>
                      </div>
                    )}

                    <dl className="mt-5 divide-y divide-[#DDD5C8] border-y border-[#DDD5C8] text-xs">
                      <div className="flex items-center justify-between py-3.5">
                        <dt className="text-[#6E675C]">Acara</dt>
                        <dd className="truncate pl-4 font-semibold">{acaraUtama.name}</dd>
                      </div>
                      <div className="flex items-center justify-between py-3.5">
                        <dt className="text-[#6E675C]">Ukuran lapak</dt>
                        <dd className="font-semibold">{formatUkuranBooth(boothDipilih)}</dd>
                      </div>
                      <div className="py-3.5">
                        <dt className="text-[#6E675C]">Fasilitas termasuk</dt>
                        <dd className="mt-2.5 flex flex-wrap gap-1.5">
                          {(boothDipilih.facilities?.length
                            ? boothDipilih.facilities.map(labelFasilitas)
                            : ['Standar bazar']
                          ).map((fas) => (
                            <span
                              key={fas}
                              className="rounded-lg border border-[#D8CEBE] bg-[#EAE3D6] px-2.5 py-1 text-[11px] font-semibold text-[#2E2A24]"
                            >
                              {fas}
                            </span>
                          ))}
                        </dd>
                      </div>
                      {infoPos?.tetangga?.length > 0 && (
                        <div className="flex items-center justify-between gap-3 py-3.5">
                          <dt className="text-[#6E675C]">Tetangga</dt>
                          <dd className="flex flex-wrap justify-end gap-1.5">
                            {infoPos.tetangga.map((t) => {
                              const warnaDot =
                                t.status === 'available'
                                  ? 'bg-[#2E8B67]'
                                  : t.status === 'booked'
                                    ? 'bg-[#B85A71]'
                                    : 'bg-[#7A746A]'
                              return (
                                <button
                                  key={t.booth_id}
                                  type="button"
                                  onClick={() => setPilihId(t.booth_id)}
                                  title={`Lihat booth ${t.code}`}
                                  className="cb-press inline-flex items-center gap-1.5 rounded-full border border-[#D5CBB9] bg-[#EAE3D6] px-2.5 py-1 text-[11px] font-semibold text-[#2A2620] hover:border-[#8C7A57] hover:bg-[#E2D9C8]"
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${warnaDot}`} />
                                  <span>{t.code}</span>
                                  <span className="font-normal text-[#6E675C]">
                                    {STATUS_BOOTH[t.status]?.label?.toLowerCase() || ''}
                                  </span>
                                </button>
                              )
                            })}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>

                  <div className="pt-6">
                    <div>
                      <span className="block text-[10px] font-semibold tracking-[0.16em] text-[#6E675C] uppercase">
                        Harga sewa
                      </span>
                      <div className="mt-0.5 flex items-baseline gap-1.5">
                        <span className="font-display text-3xl font-extrabold">{rupiah(boothDipilih.price)}</span>
                        <span className="text-xs text-[#6E675C]">/ acara</span>
                      </div>
                    </div>

                    <Link
                      href={
                        boothDipilih.status === 'available'
                          ? `/acara/${acaraUtama.slug}/ajukan?booth=${boothDipilih.booth_id}`
                          : `/acara/${acaraUtama.slug}?booth=${boothDipilih.code}`
                      }
                      className="cb-btn mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#131312] px-5 text-xs font-bold tracking-wider text-[#F2EEE7] uppercase hover:bg-[#2A2620] hover:shadow-[0_10px_24px_-8px_rgba(0,0,0,0.5)]"
                    >
                      {boothDipilih.status === 'available'
                        ? `Ajukan Booth ${boothDipilih.code}`
                        : 'Buka Denah Lengkap'}
                      <span className="cb-arrow">→</span>
                    </Link>
                    <p className="mt-2.5 text-center text-[11px] text-[#6E675C]">
                      Bayar setelah proposal disetujui. Tidak ada biaya pendaftaran.
                    </p>
                  </div>
                </div>
              )}
            </Reveal>
          </div>
        </section>
      )}

      {/* ==================== 5. DAFTAR ACARA AKTIF ==================== */}
      <section className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <Reveal className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Eyebrow>Acara</Eyebrow>
            <h2 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
              Sedang membuka pendaftaran.
            </h2>
          </div>
          <ButtonLink href="/acara" varian="secondary" size="pill">
            Lihat semua acara <span className="cb-arrow">→</span>
          </ButtonLink>
        </Reveal>

        {acara.length === 0 ? (
          <div className="rounded-3xl border border-line bg-surface p-10 text-center text-sm text-muted">
            Belum ada acara yang sedang diterbitkan saat ini.
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {acara.slice(0, 3).map((a, idx) => (
              <Reveal key={a.id} delay={idx * 110}>
                <KartuAcara a={a} index={idx} stats={statsPerAcara[a.id]} />
              </Reveal>
            ))}
          </div>
        )}
      </section>

      {/* ==================== 6. CARA MENYEWA (4 LANGKAH) ==================== */}
      <section id="cara-menyewa" className="border-t border-line py-16 sm:py-24">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <Reveal className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Eyebrow>Cara menyewa</Eyebrow>
              <h2 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
                Empat langkah, satu alur jelas.
              </h2>
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-muted">
              Semua perubahan status tercatat otomatis dan bisa dipantau dari Pengajuan Saya.
            </p>
          </Reveal>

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
            ].map((l, idx) => (
              <Reveal
                key={l.no}
                delay={idx * 110}
                className="group relative space-y-3 border-t border-line pt-5"
              >
                <span
                  aria-hidden="true"
                  className="absolute -top-px left-0 h-px w-full origin-left scale-x-0 bg-primary transition-transform duration-500 ease-out group-hover:scale-x-100"
                />
                <span className="block font-display text-4xl font-extrabold text-transparent transition-colors duration-500 [-webkit-text-stroke:1.2px_#938D83] group-hover:[-webkit-text-stroke:1.2px_#E5D5BC]">
                  {l.no}
                </span>
                <h3 className="font-display text-lg font-bold text-ink">{l.judul}</h3>
                <p className="text-xs leading-relaxed text-ink-2">{l.ket}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== 7. BAND CREAM UNTUK PANITIA (D01) ==================== */}
      <section className="bg-[#EFE8DB] py-16 text-[#1A1816] sm:py-24">
        <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <Reveal className="space-y-5 lg:col-span-5">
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
              className="cb-btn inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#131312] px-6 text-xs font-bold tracking-wider text-[#F2EEE7] uppercase hover:bg-[#2A2620] hover:shadow-[0_10px_24px_-8px_rgba(0,0,0,0.5)]"
            >
              Masuk Akun Panitia <span className="cb-arrow">→</span>
            </Link>
          </Reveal>

          {/* Mini Dashboard Mockup */}
          <Reveal
            delay={150}
            className="rounded-3xl border border-[#2E2B27] bg-[#161513] p-5 text-ink shadow-2xl lg:col-span-7"
          >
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
          </Reveal>
        </div>
      </section>

      {/* ==================== 8. FAQ & BANTUAN ==================== */}
      <section id="bantuan" className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-12">
          <Reveal className="space-y-4 lg:col-span-4">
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
                className="cb-btn inline-flex h-10 items-center justify-center gap-2 rounded-full border border-line bg-surface px-5 text-xs font-semibold text-ink hover:border-primary/50 hover:bg-surface-2"
              >
                <Icon name="chat" size={14} /> Hubungi Panitia
              </a>
            ) : (
              <ButtonLink href="/acara" varian="secondary" size="pill">
                Lihat Kontak Acara
              </ButtonLink>
            )}
          </Reveal>

          <Reveal delay={120} className="divide-y divide-line border-y border-line lg:col-span-8">
            {FAQ.map((item, idx) => {
              const buka = faqTerbuka === idx
              return (
                <div key={item.tanya} className="py-4">
                  <button
                    type="button"
                    onClick={() => setFaqTerbuka(buka ? -1 : idx)}
                    aria-expanded={buka}
                    className="group flex w-full items-center justify-between gap-4 text-left"
                  >
                    <span
                      className={`font-display text-base font-bold transition-colors duration-300 ${
                        buka ? 'text-primary' : 'text-ink group-hover:text-primary'
                      }`}
                    >
                      {item.tanya}
                    </span>
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border transition-all duration-300 ease-out ${
                        buka
                          ? 'rotate-45 border-primary bg-primary text-[#131312]'
                          : 'border-line bg-surface text-ink-2 group-hover:border-primary/50 group-hover:text-ink'
                      }`}
                    >
                      <Icon name="plus" size={13} />
                    </span>
                  </button>
                  <div className="cb-collapse" data-open={buka} aria-hidden={!buka}>
                    <div>
                      <p className="pt-3 pr-8 text-sm leading-relaxed text-ink-2">{item.jawab}</p>
                    </div>
                  </div>
                </div>
              )
            })}
          </Reveal>
        </div>
      </section>

      {/* ==================== 9. CTA BAWAH & FOOTER WORDMARK (D01) ==================== */}
      <section className="border-t border-line bg-[#10100F] pt-16 pb-20 text-center md:pb-8">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <p className="text-[11px] font-semibold tracking-[0.22em] text-muted uppercase">
            {acaraUtama ? `${acaraUtama.name} · Pendaftaran dibuka` : 'CampusBooth'}
          </p>
          <Reveal>
            <h2 className="mx-auto mt-3 max-w-xl font-display text-3xl font-extrabold text-ink sm:text-5xl">
              Lapak terbaik selalu diambil duluan.
            </h2>
          </Reveal>
          <Reveal delay={120} className="mt-7 flex flex-wrap justify-center gap-3">
            <ButtonLink href={acaraUtama ? `/acara/${acaraUtama.slug}` : '/acara'} size="pill">
              Lihat Denah <span className="cb-arrow">→</span>
            </ButtonLink>
            <ButtonLink href="/daftar" varian="secondary" size="pill">
              Buat Akun
            </ButtonLink>
          </Reveal>

          <div className="mt-16 flex flex-col items-center justify-between gap-4 border-t border-line pt-6 text-xs text-muted sm:flex-row">
            <p>© 2027 CampusBooth · Capstone Client Side Programming</p>
            <div className="flex flex-wrap items-center gap-5">
              <Link href="/acara" className="cb-link-underline transition-colors hover:text-ink">Acara</Link>
              <Link href="/verifikasi" className="cb-link-underline transition-colors hover:text-ink">Cek surat</Link>
              <Link href="/#bantuan" className="cb-link-underline transition-colors hover:text-ink">Bantuan</Link>
              <Link href="/masuk" className="cb-link-underline transition-colors hover:text-ink">Masuk panitia</Link>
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
