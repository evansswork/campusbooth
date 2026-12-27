import { useMemo, useState } from 'react'
import Layout from '@/components/Layout'
import KartuAcara, { statusPendaftaran } from '@/components/KartuAcara'
import { Alert, ButtonLink, Eyebrow, Icon, Input, SegmentedTabs } from '@/components/ui'
import { createClient } from '@/lib/supabase/server'

export async function getServerSideProps(context) {
  const supabase = createClient(context.req, context.res)
  const { data, error } = await supabase
    .from('events')
    .select('id, slug, name, description, location, start_date, end_date, registration_opens_at, registration_closes_at, status')
    .in('status', ['published', 'finished', 'cancelled'])
    .order('start_date', { ascending: true })

  const acara = data ?? []
  let boothRingkas = []
  let galatBooth = null
  if (acara.length > 0) {
    const { data: b, error: errBooth } = await supabase
      .from('public_booth_status')
      .select('event_id, status, price')
      .in('event_id', acara.map((a) => a.id))
    boothRingkas = b ?? []
    galatBooth = errBooth
  }

  if (error || galatBooth) console.error('Gagal memuat daftar acara:', (error || galatBooth).message)

  return {
    props: {
      acara,
      boothRingkas,
      galat: error || galatBooth ? 'Data acara belum bisa dimuat lengkap. Muat ulang halaman ini beberapa saat lagi.' : null,
    },
  }
}

export default function DaftarAcara({ acara, boothRingkas, galat }) {
  const [cari, setCari] = useState('')
  const [tab, setTab] = useState('aktif') // 'semua' | 'aktif' | 'lain'

  const statsMap = useMemo(() => {
    const m = {}
    for (const b of boothRingkas) {
      if (!m[b.event_id]) m[b.event_id] = { total: 0, available: 0, minPrice: null }
      m[b.event_id].total += 1
      if (b.status === 'available') m[b.event_id].available += 1
      if (m[b.event_id].minPrice === null || b.price < m[b.event_id].minPrice) {
        m[b.event_id].minPrice = b.price
      }
    }
    return m
  }, [boothRingkas])

  const tersaring = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return acara.filter((a) => {
      if (tab === 'aktif' && a.status !== 'published') return false
      if (tab === 'lain' && a.status === 'published') return false
      if (!q) return true
      return (
        a.name?.toLowerCase().includes(q) ||
        a.location?.toLowerCase().includes(q) ||
        a.description?.toLowerCase().includes(q)
      )
    })
  }, [acara, cari, tab])

  const jmlAktif = acara.filter((a) => a.status === 'published').length
  const jmlLain = acara.length - jmlAktif

  return (
    <Layout title="Daftar Acara">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>Jelajahi Bazar</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
            Acara & Denah Booth
          </h1>
          <p className="mt-1.5 text-sm text-ink-2">
            Pilih acara kampus yang sedang membuka pendaftaran, cek posisi booth di denah, lalu kirim proposal.
          </p>
        </div>

        <ButtonLink href="/verifikasi" varian="secondary" size="sm">
          <Icon name="shield" size={15} />
          <span>Cek keaslian surat</span>
        </ButtonLink>
      </div>

      {galat && (
        <div className="mt-5">
          <Alert warna="bad">{galat}</Alert>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="mt-7 flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <SegmentedTabs
          className="self-start"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'aktif', label: `Sedang buka (${jmlAktif})` },
            { id: 'semua', label: `Semua (${acara.length})` },
            ...(jmlLain > 0 ? [{ id: 'lain', label: `Selesai & batal (${jmlLain})` }] : []),
          ]}
        />

        <div className="relative w-full md:w-72">
          <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted">
            <Icon name="search" size={15} />
          </span>
          <Input
            placeholder="Cari nama acara atau lokasi…"
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {/* Event Grid */}
      <div className="mt-6">
        {galat && acara.length === 0 ? null : tersaring.length === 0 ? (
          <div className="rounded-3xl border border-line bg-surface p-12 text-center">
            <p className="font-display text-lg font-bold text-ink">Tidak ada acara yang cocok</p>
            <p className="mt-1 text-sm text-muted">
              {tab === 'aktif' && jmlLain > 0
                ? 'Belum ada acara yang sedang terbit. Kamu bisa melihat arsip acara selesai atau dibatalkan.'
                : 'Coba kata kunci lain atau ubah filter status acara.'}
            </p>
            {tab === 'aktif' && jmlLain > 0 && (
              <button
                type="button"
                onClick={() => setTab('semua')}
                className="mt-4 text-sm font-semibold text-primary hover:underline"
              >
                Tampilkan semua acara →
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {tersaring.map((a) => (
              <KartuAcara
                key={a.id}
                a={a}
                index={Math.max(0, acara.findIndex((x) => x.id === a.id))}
                stats={statsMap[a.id]}
              />
            ))}
          </div>
        )}
      </div>
    </Layout>
  )
}
