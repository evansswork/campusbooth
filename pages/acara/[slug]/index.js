import Link from 'next/link'
import { useRouter } from 'next/router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Layout, { useUser } from '@/components/Layout'
import Denah, { dekatPanggung, Denah3D, DenahSkeleton, formatUkuranBooth, posisiDeskriptif, useBooths } from '@/components/Denah'
import { bolehDiajukan, rentangTanggal, slotDibukaLagi, statusPendaftaran } from '@/components/KartuAcara'
import { Alert, Button, ButtonLink, Card, Eyebrow, Icon, SegmentedTabs, StatusBadge, Toast } from '@/components/ui'
import { createClient as createServerClient } from '@/lib/supabase/server'
import { createClient as createBrowserClient } from '@/lib/supabase/component'
import { dataWajib } from '@/lib/supabase/hasil'
import { BUCKET, linkPublik } from '@/lib/storage'
import { rupiah, tanggalJam, tanggalPendek } from '@/lib/format'
import { labelFasilitas, linkWa, STATUS_BOOTH } from '@/lib/label'
import { hexWarnaBooth } from '@/lib/palet'

export async function getServerSideProps(context) {
  const supabase = createServerClient(context.req, context.res)
  const acaraRes = await supabase
    .from('events')
    .select(
      'id, slug, name, description, location, start_date, end_date, registration_opens_at, registration_closes_at, status, map_image_path, map_width_px, map_height_px, area_width_m, area_length_m, contact_name, contact_whatsapp, contact_email, service_hours, cancelled_reason'
    )
    .eq('slug', context.params.slug)
    .maybeSingle()
  const acara = dataWajib(acaraRes, 'acara')

  if (!acara || acara.status === 'draft') return { notFound: true }

  const boothsRes = await supabase
    .from('public_booth_status')
    .select('*')
    .eq('event_id', acara.id)
    .order('code')
  const booths = dataWajib(boothsRes, 'status booth')

  // Cek peran & pembatasan bila user sedang login (untuk D23 & D24)
  let guardAwal = { peran: null, pembatasan: null, pengajuanAktif: null }
  const { data: claimsData } = await supabase.auth.getClaims()
  const uid = claimsData?.claims?.sub
  if (uid) {
    const [memRes, restRes, appRes] = await Promise.all([
      supabase.from('event_members').select('role').eq('event_id', acara.id).eq('user_id', uid).maybeSingle(),
      supabase.from('event_restrictions').select('reason').eq('event_id', acara.id).eq('tenant_id', uid).maybeSingle(),
      supabase
        .from('applications')
        .select('id, status, booths(code)')
        .eq('event_id', acara.id)
        .eq('tenant_id', uid)
        .in('status', ['submitted', 'awaiting_payment', 'payment_review', 'confirmed'])
        .maybeSingle(),
    ])
    const aktif = dataWajib(appRes, 'pengajuan aktif')
    guardAwal = {
      peran: dataWajib(memRes, 'peran panitia')?.role || null,
      pembatasan: dataWajib(restRes, 'pembatasan tenant')?.reason || null,
      pengajuanAktif: aktif
        ? { id: aktif.id, status: aktif.status, code: (Array.isArray(aktif.booths) ? aktif.booths[0] : aktif.booths)?.code }
        : null,
    }
  }

  return {
    props: {
      acara,
      boothAwal: booths ?? [],
      guardAwal,
      modeAwal: context.query.view === '3d' ? '3d' : '2d',
    },
  }
}

export function LayarDenahAcara({ acara, boothAwal, guardAwal, modeAwal = '2d' }) {
  const router = useRouter()
  const user = useUser()
  const [mode, setMode] = useState(modeAwal)
  const [guard, setGuard] = useState(guardAwal)
  const [toastKonflik, setToastKonflik] = useState(null) // { code, id } untuk D18
  const [konflikId, setKonflikId] = useState(null)

  const boothPertama = useMemo(
    () =>
      boothAwal.find((b) => b.booth_id === router.query.booth || b.code === router.query.booth) ||
      boothAwal.find((b) => b.status === 'available') ||
      boothAwal[0] ||
      null,
    [boothAwal, router.query.booth]
  )
  const [pilihId, setPilihId] = useState(boothPertama?.booth_id ?? null)
  const [sheetBuka, setSheetBuka] = useState(false)

  // Deteksi realtime saat booth yang sedang dipilih tiba-tiba diambil orang lain (D18)
  const tanganiPerubahanRealtime = useCallback(
    (lama, baru) => {
      if (!pilihId) return
      const sebelum = lama.find((x) => x.booth_id === pilihId)
      const sesudah = baru.find((x) => x.booth_id === pilihId)
      if (sebelum?.status === 'available' && sesudah && sesudah.status !== 'available') {
        setKonflikId(pilihId)
        setToastKonflik({
          title: `${sesudah.code} sudah tidak tersedia`,
          description: 'Denah diperbarui otomatis.',
        })
      }
    },
    [pilihId]
  )

  const [booths, , memuat, , galatBooth] = useBooths(acara.id, boothAwal, tanganiPerubahanRealtime)

  // Segarkan guard saat user berubah di klien
  useEffect(() => {
    if (!user?.id) return
    const supabase = createBrowserClient()
    Promise.all([
      supabase.from('event_members').select('role').eq('event_id', acara.id).eq('user_id', user.id).maybeSingle(),
      supabase.from('event_restrictions').select('reason').eq('event_id', acara.id).eq('tenant_id', user.id).maybeSingle(),
      supabase
        .from('applications')
        .select('id, status, booths(code)')
        .eq('event_id', acara.id)
        .eq('tenant_id', user.id)
        .in('status', ['submitted', 'awaiting_payment', 'payment_review', 'confirmed'])
        .maybeSingle(),
    ]).then(([memRes, restRes, appRes]) => {
      // Gagal menyegarkan: pertahankan hasil dari server, jangan dianggap "tanpa batasan"
      const gagal = memRes.error || restRes.error || appRes.error
      if (gagal) return console.error('Gagal menyegarkan status akun:', gagal.message)
      setGuard({
        peran: memRes.data?.role || null,
        pembatasan: restRes.data?.reason || null,
        pengajuanAktif: appRes.data
          ? { id: appRes.data.id, status: appRes.data.status, code: (Array.isArray(appRes.data.booths) ? appRes.data.booths[0] : appRes.data.booths)?.code }
          : null,
      })
    })
  }, [user?.id, acara.id])

  // Filter & Pencarian (D03)
  const [filterStatus, setFilterStatus] = useState('all') // 'all' | 'available' | 'booked' | 'filled' | 'closed'
  const [cari, setCari] = useState('')
  const [fListrik, setFListrik] = useState(false)
  const [fPanggung, setFPanggung] = useState(false)
  const [fMurah, setFMurah] = useState(false)

  const ambangMurah = useMemo(() => {
    const harga = booths.map((b) => b.price).filter((p) => p != null)
    return harga.length ? Math.min(...harga) : null
  }, [booths])

  const cocokSet = useMemo(() => {
    const adaFilter = filterStatus !== 'all' || cari.trim() || fListrik || fPanggung || fMurah
    if (!adaFilter) return null
    const q = cari.trim().toLowerCase()
    const s = new Set()
    for (const b of booths) {
      if (filterStatus !== 'all' && b.status !== filterStatus) continue
      if (q && !b.code.toLowerCase().includes(q) && !(b.business_name || '').toLowerCase().includes(q)) continue
      if (fListrik && !(b.facilities || []).some((f) => String(f).toLowerCase().includes('listrik'))) continue
      if (fPanggung && !dekatPanggung(b)) continue
      if (fMurah && b.price > ambangMurah) continue
      s.add(b.booth_id)
    }
    return s
  }, [booths, filterStatus, cari, fListrik, fPanggung, fMurah, ambangMurah])

  const jumlah = useMemo(
    () =>
      booths.reduce(
        (m, b) => {
          m[b.status] += 1
          return m
        },
        { available: 0, booked: 0, filled: 0, closed: 0 }
      ),
    [booths]
  )

  const pilih = booths.find((b) => b.booth_id === pilihId) || null
  const daftar = statusPendaftaran(acara)
  const infoPos = pilih ? posisiDeskriptif(pilih, booths) : null

  const sedangKonflik = pilih && konflikId === pilih.booth_id && pilih.status !== 'available'
  const alternatifSerupa = pilih
    ? booths
        .filter((b) => b.status === 'available' && b.booth_id !== pilih.booth_id)
        .sort((a, b) => Math.abs(a.price - pilih.price) - Math.abs(b.price - pilih.price))
        .slice(0, 2)
    : []

  function klikBooth(b) {
    setPilihId(b.booth_id)
    if (konflikId && b.booth_id !== konflikId) setKonflikId(null)
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSheetBuka(true)
    }
  }

  function resetFilter() {
    setFilterStatus('all')
    setCari('')
    setFListrik(false)
    setFPanggung(false)
    setFMurah(false)
  }

  const linkAjukan = pilih
    ? user
      ? `/acara/${acara.slug}/ajukan/${encodeURIComponent(pilih.code)}`
      : `/masuk?next=${encodeURIComponent(`/acara/${acara.slug}/ajukan/${encodeURIComponent(pilih.code)}`)}`
    : '#'

  return (
    <Layout title={acara.name}>
      <Toast
        open={Boolean(toastKonflik)}
        onClose={() => setToastKonflik(null)}
        title={toastKonflik?.title}
        description={toastKonflik?.description}
      />

      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-xs text-muted" aria-label="Breadcrumb">
        <Link href="/acara" className="hover:text-ink">Acara</Link>
        <span>›</span>
        <span className="text-ink-2">{acara.name}</span>
      </nav>

      {/* Header Acara (D03) */}
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
        <div>
          <Eyebrow>{mode === '3d' ? 'Denah 3D' : 'Denah Acara'}</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">{acara.name}</h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-ink-2 sm:text-sm">
            <span className="inline-flex items-center gap-1.5">
              <Icon name="pin" size={15} className="text-muted" />
              <span>
                {acara.location}
                {acara.area_width_m && acara.area_length_m
                  ? ` · lahan ${Number(acara.area_width_m)} × ${Number(acara.area_length_m)} m`
                  : ''}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Icon name="calendar" size={15} className="text-muted" />
              <span>{rentangTanggal(acara)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Icon name="clock" size={15} className="text-muted" />
              <span>
                {acara.status === 'cancelled'
                  ? 'Acara dibatalkan'
                  : acara.status === 'finished'
                    ? 'Acara selesai'
                    : daftar?.buka
                      ? `Pengajuan dibuka s/d ${tanggalPendek(acara.registration_closes_at)}`
                      : daftar?.detail || ''}
              </span>
            </span>
          </div>
        </div>

        {acara.contact_whatsapp && (
          <a
            href={linkWa(acara.contact_whatsapp)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink transition hover:border-primary/45 hover:bg-surface-2 sm:text-sm"
          >
            <span>Hubungi panitia</span>
          </a>
        )}
      </div>

      {/* Callout kondisi acara (G01: acara dibatalkan / pendaftaran tutup) */}
      {acara.status === 'cancelled' && (
        <div className="mt-5">
          <Alert warna="bad" judul="Acara ini dibatalkan panitia">
            {acara.cancelled_reason ? `${acara.cancelled_reason}. ` : ''}
            Pengajuan dan pembayaran baru ditutup. Tenant yang sudah lunas mendapat refund penuh, cek Pengajuan Saya.
          </Alert>
        </div>
      )}
      {acara.status === 'published' && daftar && !daftar.buka && (
        <div className="mt-5">
          <Alert warna="info" judul={`${daftar.detail} (${tanggalPendek(daftar.label === 'Segera' ? acara.registration_opens_at : acara.registration_closes_at)})`}>
            Denah tetap bisa dilihat. Booth yang dibuka lagi karena tenant sebelumnya mundur tetap menerima pengajuan sampai batas waktunya.
          </Alert>
        </div>
      )}

      {/* Grid Utama: Denah (kiri) + Panel Detail Booth (kanan) */}
      <div className="mt-6 grid items-start gap-6 md:grid-cols-12">
        {/* Kolom Denah */}
        <div className="space-y-4 md:col-span-7 lg:col-span-8">
          <Card className="p-4 sm:p-5">
            {/* Bar Kontrol 2D/3D + Filter Status */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SegmentedTabs
                value={mode}
                onChange={setMode}
                tabs={[
                  { id: '2d', label: 'Denah 2D' },
                  { id: '3d', label: 'Tampilan 3D' },
                ]}
              />

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all', label: `Semua ${booths.length}`, dot: null },
                  { id: 'available', label: `Tersedia ${jumlah.available}`, dot: 'bg-tersedia' },
                  { id: 'booked', label: `Dipesan ${jumlah.booked}`, dot: 'bg-dipesan' },
                  { id: 'filled', label: `Terisi ${jumlah.filled}`, dot: 'bg-terisi' },
                  ...(jumlah.closed > 0
                    ? [{ id: 'closed', label: `Ditutup ${jumlah.closed}`, dot: 'border border-dashed border-terisi' }]
                    : []),
                ].map((chip) => {
                  const aktif = filterStatus === chip.id
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFilterStatus(chip.id)}
                      className={`cb-press inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                        aktif
                          ? 'border-primary/60 bg-primary-soft text-ink shadow-[0_0_0_3px_rgba(229,213,188,0.08)]'
                          : 'border-line bg-[#161513] text-ink-2 hover:border-primary/40 hover:text-ink'
                      }`}
                    >
                      {chip.dot && <span className={`h-2 w-2 rounded-full ${chip.dot}`} />}
                      <span>{chip.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Bar Pencarian & Filter Fasilitas (D03) */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[190px] flex-1 sm:max-w-xs">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">
                  <Icon name="search" size={14} />
                </span>
                <input
                  type="text"
                  placeholder="Cari kode booth, mis. A2"
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  className="h-8 w-full rounded-full border border-line bg-[#161513] pr-3 pl-8 text-xs text-ink placeholder:text-muted outline-none focus:border-primary"
                />
              </div>

              {[
                { aktif: fListrik, set: setFListrik, label: 'Ada listrik' },
                { aktif: fPanggung, set: setFPanggung, label: 'Dekat panggung' },
                ...(ambangMurah != null
                  ? [{ aktif: fMurah, set: setFMurah, label: `Harga ≤ ${rupiah(ambangMurah)}` }]
                  : []),
              ].map((f) => (
                <button
                  key={f.label}
                  type="button"
                  onClick={() => f.set((v) => !v)}
                  className={`cb-press inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium ${
                    f.aktif
                      ? 'border-primary bg-primary-soft text-ink'
                      : 'border-line bg-[#161513] text-ink-2 hover:border-primary/35 hover:text-ink'
                  }`}
                >
                  {f.aktif && <Icon name="check" size={12} className="text-primary" />}
                  <span>{f.label}</span>
                </button>
              ))}
            </div>

            {cocokSet && (
              <div className="mt-2.5 flex items-center gap-2 text-xs text-muted">
                <span>{cocokSet.size} booth cocok</span>
                <span>·</span>
                <button type="button" onClick={resetFilter} className="font-semibold text-primary hover:underline">
                  Reset
                </button>
              </div>
            )}

            {galatBooth && (
              <Alert warna="warn" className="mt-3">
                Status booth belum bisa disegarkan. Yang tampil adalah data terakhir, dan akan dicoba lagi otomatis.
              </Alert>
            )}

            {/* Kanvas Denah 2D / 3D / Skeleton */}
            <div key={mode} className="cb-fade-in mt-4">
              {memuat ? (
                <DenahSkeleton />
              ) : mode === '3d' ? (
                <Denah3D
                  acara={acara}
                  booths={booths}
                  dipilih={pilih?.booth_id}
                  onPilih={klikBooth}
                  cocokSet={cocokSet}
                  tampilkanDitutup
                />
              ) : (
                <Denah
                  acara={acara}
                  booths={booths}
                  dipilih={pilih?.booth_id}
                  onPilih={klikBooth}
                  cocokSet={cocokSet}
                  tampilkanDitutup
                />
              )}
            </div>

            <p className="mt-3 flex items-center gap-2 text-xs text-muted">
              <Icon name="search" size={13} />
              <span>
                Klik booth hijau untuk melihat detail. Merah muda: sedang dipesan. Abu: terisi. Abu putus-putus: ditutup.
              </span>
            </p>
          </Card>

          {acara.description && (
            <Card>
              <h2 className="font-display text-base font-bold text-ink">Tentang acara</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-2">{acara.description}</p>
            </Card>
          )}
        </div>

        {/* Kolom Detail Booth + Ketentuan + Kontak (Desktop Sticky) */}
        <div className="space-y-4 md:sticky md:top-20 md:col-span-5 lg:col-span-4">
          {pilih ? (
            <PanelDetailBooth
              acara={acara}
              pilih={pilih}
              infoPos={infoPos}
              user={user}
              guard={guard}
              sedangKonflik={sedangKonflik}
              alternatifSerupa={alternatifSerupa}
              onPilihAlternatif={(b) => {
                setKonflikId(null)
                setPilihId(b.booth_id)
              }}
              onKembaliDenah={() => setKonflikId(null)}
              bolehDiajukanSecaraWaktu={bolehDiajukan(acara, pilih)}
              slotDibukaLagi={slotDibukaLagi(pilih)}
              linkAjukan={linkAjukan}
            />
          ) : (
            <Card>
              <h2 className="font-display text-lg font-bold text-ink">Pilih booth di denah</h2>
              <p className="mt-1 text-sm text-ink-2">
                Klik salah satu petak booth untuk melihat harga sewa, ukuran, fasilitas, dan status ketersediaannya.
              </p>
            </Card>
          )}

          {mode === '3d' ? (
            <Card>
              <h2 className="font-display text-base font-bold text-ink">Tentang tampilan 3D</h2>
              <p className="mt-2 text-xs leading-relaxed text-ink-2">
                Denah dirender menjadi proyeksi isometrik sesuai koordinat asli booth. Booth terkonfirmasi menampilkan template dan warna usaha yang diatur oleh tenant.
              </p>
            </Card>
          ) : (
            <Card>
              <h2 className="font-display text-base font-bold text-ink">Ketentuan sewa</h2>
              <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-ink-2">
                <li className="flex items-start gap-2.5">
                  <Icon name="check" size={14} className="mt-0.5 text-tersedia" />
                  <span>Bukti transfer diunggah maks. 2×24 jam setelah proposal disetujui.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Icon name="check" size={14} className="mt-0.5 text-tersedia" />
                  <span>Tidak ada pengembalian dana jika tenant mengundurkan diri.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Icon name="check" size={14} className="mt-0.5 text-tersedia" />
                  <span>Pengembalian penuh jika panitia membatalkan acara.</span>
                </li>
              </ul>
            </Card>
          )}

          {(acara.contact_name || acara.contact_whatsapp || acara.contact_email || acara.service_hours) && (
            <Card>
              <h2 className="font-display text-base font-bold text-ink">Kontak resmi</h2>
              <ul className="mt-3 space-y-2 text-xs text-ink-2">
                {acara.contact_name && (
                  <li className="flex items-center gap-2.5">
                    <Icon name="users" size={14} className="text-muted" />
                    <span>{acara.contact_name} · Panitia</span>
                  </li>
                )}
                {acara.contact_whatsapp && (
                  <li className="flex items-center gap-2.5">
                    <Icon name="chat" size={14} className="text-muted" />
                    <a
                      href={linkWa(acara.contact_whatsapp)}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-primary hover:underline"
                    >
                      WhatsApp {acara.contact_whatsapp}
                    </a>
                  </li>
                )}
                {acara.contact_email && (
                  <li className="flex items-center gap-2.5">
                    <Icon name="mail" size={14} className="text-muted" />
                    <a href={`mailto:${acara.contact_email}`} className="hover:text-primary hover:underline">
                      {acara.contact_email}
                    </a>
                  </li>
                )}
                {acara.service_hours && (
                  <li className="flex items-center gap-2.5">
                    <Icon name="clock" size={14} className="text-muted" />
                    <span>{acara.service_hours}</span>
                  </li>
                )}
              </ul>
            </Card>
          )}
        </div>
      </div>

      {/* Bottom Sheet Mobile (M01 & M05 · < 768px saat booth diklik) */}
      {sheetBuka && pilih && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-xs md:hidden"
          onClick={(e) => e.target === e.currentTarget && setSheetBuka(false)}
        >
          <div className="sheet-up w-full rounded-t-3xl border-t border-primary/40 bg-surface p-5 pb-8 shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-11 rounded-full bg-line" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-3xl font-extrabold text-ink">{pilih.code}</h2>
                <p className="mt-0.5 text-xs text-ink-2">{infoPos?.ringkas}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge peta={STATUS_BOOTH} status={pilih.status} />
                <button
                  type="button"
                  onClick={() => setSheetBuka(false)}
                  aria-label="Tutup detail booth"
                  className="rounded-lg p-1 text-muted hover:text-ink"
                >
                  <Icon name="x" size={18} />
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-[#141312] p-3">
                <p className="text-[11px] text-muted">Harga</p>
                <p className="mt-0.5 font-display text-sm font-bold text-ink">{rupiah(pilih.price)}</p>
              </div>
              <div className="rounded-xl bg-[#141312] p-3">
                <p className="text-[11px] text-muted">Ukuran</p>
                <p className="mt-0.5 font-display text-sm font-bold text-ink">{formatUkuranBooth(pilih)}</p>
              </div>
              <div className="rounded-xl bg-[#141312] p-3">
                <p className="text-[11px] text-muted">Fasilitas</p>
                <p className="mt-0.5 truncate font-display text-sm font-bold text-ink">
                  {pilih.facilities?.[0] ? labelFasilitas(pilih.facilities[0]) : 'Standar'}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {bolehDiajukan(acara, pilih) && !guard.peran && !guard.pembatasan && !guard.pengajuanAktif ? (
                <ButtonLink href={linkAjukan} size="lg" className="w-full">
                  Ajukan booth ini
                </ButtonLink>
              ) : guard.pengajuanAktif ? (
                <ButtonLink href="/pengajuan" varian="secondary" size="lg" className="w-full">
                  Lihat pengajuan aktif ({guard.pengajuanAktif.code})
                </ButtonLink>
              ) : (
                <Button disabled size="lg" className="w-full">
                  {guard.peran
                    ? 'Akun panitia tidak dapat mengajukan'
                    : guard.pembatasan
                      ? 'Pengajuan dibatasi Ketua'
                      : 'Booth tidak tersedia'}
                </Button>
              )}

              {acara.contact_whatsapp && (
                <a
                  href={linkWa(acara.contact_whatsapp)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-10 w-full items-center justify-center gap-2 text-xs font-semibold text-ink-2 hover:text-ink"
                >
                  <Icon name="chat" size={14} /> Hubungi panitia
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}

function PanelDetailBooth({
  acara,
  pilih,
  infoPos,
  user,
  guard,
  sedangKonflik,
  alternatifSerupa,
  onPilihAlternatif,
  onKembaliDenah,
  bolehDiajukanSecaraWaktu,
  slotDibukaLagi,
  linkAjukan,
}) {
  // D18: Booth baru saja diambil saat dilihat
  if (sedangKonflik) {
    return (
      <div className="rounded-2xl border border-dipesan/55 bg-surface p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-4xl font-extrabold text-ink">{pilih.code}</h2>
          <StatusBadge peta={STATUS_BOOTH} status={pilih.status} />
        </div>
        <p className="mt-3 text-sm leading-relaxed text-ink-2">
          Booth ini baru saja dipesan tenant lain beberapa detik lalu. Pilihanmu belum terkirim, jadi tidak ada yang hilang.
        </p>

        {alternatifSerupa.length > 0 && (
          <div className="mt-5 space-y-2.5">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-muted uppercase">
              Booth serupa yang masih tersedia
            </p>
            {alternatifSerupa.map((alt) => (
              <button
                key={alt.booth_id}
                type="button"
                onClick={() => onPilihAlternatif(alt)}
                className="flex w-full items-center justify-between rounded-xl border border-tersedia/45 bg-tersedia-soft/65 px-3.5 py-2.5 text-left text-xs transition hover:bg-tersedia-soft"
              >
                <span>
                  <b className="mr-2 font-display text-sm text-tersedia-ink">{alt.code}</b>
                  <span className="text-ink-2">{formatUkuranBooth(alt)} · {rupiah(alt.price)}</span>
                </span>
                <span className="font-semibold text-tersedia-ink">Pilih →</span>
              </button>
            ))}
          </div>
        )}

        <Button varian="secondary" className="mt-4 w-full" onClick={onKembaliDenah}>
          Kembali ke denah
        </Button>
      </div>
    )
  }

  const ukuran = formatUkuranBooth(pilih)
  const luasAngka =
    pilih.width_m != null && pilih.length_m != null
      ? Number(pilih.width_m) * Number(pilih.length_m)
      : NaN
  const luas = Number.isFinite(luasAngka) && luasAngka > 0
    ? ` · ${luasAngka.toFixed(1).replace(/\.0$/, '').replace('.', ',')} m²`
    : ''

  return (
    <Card highlight={pilih.status === 'available'}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-4xl font-extrabold text-ink">{pilih.code}</h2>
          <p className="mt-1 text-xs text-ink-2">{infoPos?.ringkas}</p>
        </div>
        <StatusBadge peta={STATUS_BOOTH} status={pilih.status} />
      </div>

      <dl className="mt-5 divide-y divide-line border-y border-line text-xs sm:text-sm">
        <div className="flex items-center justify-between py-2.5">
          <dt className="text-muted">Harga sewa</dt>
          <dd className="font-display text-base font-extrabold text-ink">{rupiah(pilih.price)}</dd>
        </div>
        <div className="flex items-center justify-between py-2.5">
          <dt className="text-muted">Ukuran</dt>
          <dd className="font-semibold text-ink">{ukuran}{luas}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt className="text-muted">Fasilitas</dt>
          <dd className="text-right font-semibold text-ink">
            {pilih.facilities?.length ? pilih.facilities.map(labelFasilitas).join(', ') : 'Standar bazar'}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt className="text-muted">{pilih.business_name ? 'Ditempati' : 'Tampilan'}</dt>
          <dd className="flex items-center justify-end gap-2 text-right font-semibold text-ink">
            {pilih.status === 'filled' && pilih.design_logo_path && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={linkPublik(createBrowserClient(), BUCKET.BOOTH_ASSETS, pilih.design_logo_path)}
                alt={pilih.design_sign_text || pilih.business_name || pilih.code}
                className="h-6 w-6 shrink-0 rounded-full border border-line object-cover"
              />
            )}
            <span>
              {pilih.business_name
                ? pilih.design_sign_text && pilih.design_sign_text !== pilih.business_name
                  ? `${pilih.business_name} (${pilih.design_sign_text})`
                  : pilih.business_name
                : pilih.design_template || 'Kosong'}
            </span>
          </dd>
        </div>
        {pilih.status === 'filled' && (pilih.design_template || pilih.design_color) && (
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-muted">Desain booth</dt>
            <dd className="flex items-center justify-end gap-2 text-right text-xs font-semibold text-ink-2 capitalize">
              {pilih.design_color && (
                <span
                  className="h-3 w-3 shrink-0 rounded-full ring-1 ring-white/25"
                  style={{ backgroundColor: hexWarnaBooth(pilih.design_color) }}
                />
              )}
              <span>{pilih.design_template || 'Standar'}</span>
            </dd>
          </div>
        )}
        {infoPos?.tetangga?.length > 0 && (
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-muted">Tetangga</dt>
            <dd className="flex flex-wrap justify-end gap-1.5">
              {infoPos.tetangga.map((t) => {
                const dot =
                  t.status === 'available'
                    ? 'bg-tersedia'
                    : t.status === 'booked'
                      ? 'bg-dipesan'
                      : 'bg-terisi'
                return (
                  <button
                    key={t.booth_id}
                    type="button"
                    onClick={() => onPilihAlternatif(t)}
                    className="cb-press inline-flex items-center gap-1.5 rounded-full border border-line bg-[#161513] px-2.5 py-0.5 text-xs font-medium text-ink-2 hover:border-primary/45 hover:text-ink"
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                    <span className="font-semibold text-ink">{t.code}</span>
                    <span>{t.business_name || STATUS_BOOTH[t.status]?.label?.toLowerCase() || ''}</span>
                  </button>
                )
              })}
            </dd>
          </div>
        )}
      </dl>

      {/* Callout kondisi spesifik booth & peran (D23, D24, G01) */}
      <div className="mt-4 space-y-3">
        {slotDibukaLagi && pilih.status === 'available' && (
          <Alert warna="info" judul={`${pilih.code} dibuka lagi sampai ${tanggalJam(pilih.reopened_until)}`}>
            Tenant sebelumnya mundur. Tenggat bayar mengikuti aturan slot dibuka ulang.
          </Alert>
        )}

        {pilih.status === 'closed' && (
          <Alert warna="bad" judul={`${pilih.code} ditutup`}>
            Tenant mundur mulai H-1, jadi booth ini tidak menerima pengajuan sampai acara selesai.
          </Alert>
        )}

        {guard.peran && (
          <Alert
            warna="info"
            icon="users"
            judul={guard.peran === 'ketua' ? 'Kamu Ketua acara ini' : 'Kamu Ketua atau panitia di acara ini'}
          >
            Ketua dan panitia tidak boleh mengajukan booth di acara tempatnya bertugas. Kelola acara ini dari dashboard.
          </Alert>
        )}

        {!guard.peran && guard.pembatasan && (
          <Alert warna="bad" judul="Pengajuanmu di acara ini dibatasi">
            Ketua acara membatasi pengajuan dari akunmu setelah meninjau laporan. Alasan: {guard.pembatasan}. Kalau menurutmu keliru, hubungi panitia.
          </Alert>
        )}

        {!guard.peran && !guard.pembatasan && guard.pengajuanAktif && (
          <Alert warna="info" judul={`Kamu sudah punya pengajuan aktif (Booth ${guard.pengajuanAktif.code})`}>
            Maksimal 1 pengajuan aktif per acara. Pantau statusnya di halaman Pengajuan Saya.
          </Alert>
        )}

        {user === null && bolehDiajukanSecaraWaktu && (
          <Alert warna="info" judul={`Masuk dulu untuk mengajukan ${pilih.code}`}>
            Setelah masuk, kamu langsung diarahkan ke formulir pengajuan dengan {pilih.code} terpilih.
          </Alert>
        )}

        {/* Tombol Utama */}
        {guard.peran || guard.pembatasan ? (
          <>
            <Button disabled size="lg" className="w-full">
              Ajukan booth ini
            </Button>
            <p className="text-xs text-muted">
              {guard.peran
                ? 'Tombol Ajukan nonaktif untuk semua akun panitia acara ini.'
                : 'Kamu tetap bisa melihat denah, harga, dan kontak panitia.'}
            </p>
          </>
        ) : guard.pengajuanAktif ? (
          <ButtonLink href="/pengajuan" varian="secondary" size="lg" className="w-full">
            Buka Pengajuan Saya
          </ButtonLink>
        ) : bolehDiajukanSecaraWaktu ? (
          <>
            <ButtonLink href={linkAjukan} size="lg" className="w-full">
              Ajukan booth ini
            </ButtonLink>
            <p className="text-xs text-muted">
              Maks. 1 pengajuan aktif per acara. Harga disalin ke pengajuan saat dikirim.
            </p>
          </>
        ) : (
          <Button disabled size="lg" className="w-full">
            Booth tidak tersedia
          </Button>
        )}
      </div>
    </Card>
  )
}

export default LayarDenahAcara
