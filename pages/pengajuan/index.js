import Link from 'next/link'
import { useRouter } from 'next/router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Layout from '@/components/Layout'
import {
  Alert,
  BoothChip,
  Button,
  ButtonLink,
  Card,
  ConfirmDialog,
  EmptyState,
  Eyebrow,
  Icon,
  StatusBadge,
  StepTracker,
} from '@/components/ui'
import {
  BlokPembayaran,
  BlokRefund,
  BlokSuratKonfirmasi,
  RiwayatBuktiBayar,
  SELECT_PENGAJUAN,
  bukaFilePrivat,
  satu,
  ukuranBoothDariEmbed,
  useWaktuSekarang,
} from '@/components/PengajuanBlok'
import { createClient } from '@/lib/supabase/component'
import { dataWajib } from '@/lib/supabase/hasil'
import { requireUser } from '@/lib/supabase/require-user'
import { BUCKET } from '@/lib/storage'
import { rupiah, tanggalJam, tanggalPendek } from '@/lib/format'
import { linkWa, STATUS_PENGAJUAN } from '@/lib/label'

const STATUS_AKTIF_TAB = ['submitted', 'awaiting_payment', 'payment_review', 'confirmed', 'awaiting_refund']

export async function getServerSideProps(context) {
  const auth = await requireUser(context)
  if (auth.redirect) return auth

  const uid = auth.claims.sub
  const [appsRes, profRes, acaraBukaRes] = await Promise.all([
    auth.supabase
      .from('applications')
      .select(SELECT_PENGAJUAN)
      .eq('tenant_id', uid)
      .order('created_at', { ascending: false }),
    auth.supabase.from('profiles').select('full_name').eq('id', uid).maybeSingle(),
    auth.supabase
      .from('events')
      .select('id, slug, name, start_date, end_date')
      .eq('status', 'published')
      .order('start_date', { ascending: true })
      .limit(2),
  ])

  const acaraBuka = dataWajib(acaraBukaRes, 'acara yang buka') ?? []
  let ketersediaanAcara = {}
  if (acaraBuka.length > 0) {
    const boothRes = await auth.supabase
      .from('public_booth_status')
      .select('event_id, status')
      .in('event_id', acaraBuka.map((e) => e.id))
    for (const b of dataWajib(boothRes, 'status booth') || []) {
      if (b.status === 'available') {
        ketersediaanAcara[b.event_id] = (ketersediaanAcara[b.event_id] || 0) + 1
      }
    }
  }

  return {
    props: {
      awal: dataWajib(appsRes, 'pengajuan') ?? [],
      userId: uid,
      namaPemilik: dataWajib(profRes, 'profil')?.full_name || auth.claims.user_metadata?.full_name || '',
      emailPemilik: auth.claims.email || '',
      acaraBuka,
      ketersediaanAcara,
    },
  }
}

function stepUtamaIndex(status) {
  switch (status) {
    case 'submitted':
      return 1 // Dikirim selesai, Review Ketua aktif
    case 'awaiting_payment':
      return 2 // Dikirim & Disetujui selesai, Pembayaran aktif
    case 'payment_review':
      return 3 // Verifikasi aktif
    case 'confirmed':
      return 5 // Semua selesai
    default:
      return 0
  }
}

// ---------------- Blok Menunggu Review & Modal Tarik Pengajuan (D11) ----------------

function BlokMenungguReview({ app, segar }) {
  const ev = satu(app.events)
  const booth = satu(app.booths)
  const [modalTarik, setModalTarik] = useState(false)
  const [loading, setLoading] = useState(false)
  const [galat, setGalat] = useState('')

  async function tarik() {
    setLoading(true)
    setGalat('')
    const { error } = await createClient().rpc('withdraw_application', {
      p_application_id: app.id,
    })
    setLoading(false)
    if (error) {
      setModalTarik(false)
      setGalat(error.message)
      return
    }
    setModalTarik(false)
    segar()
  }

  const namaFile = String(app.proposal_path || '').split('/').pop() || 'proposal.pdf'

  return (
    <div className="space-y-4">
      {galat && <Alert warna="bad">{galat}</Alert>}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-info/25 bg-info-soft/85 p-5 text-info-ink lg:col-span-7">
          <p className="font-display text-base font-bold text-ink">
            Ketua sedang meninjau proposalmu
          </p>
          <p className="mt-2 text-xs leading-relaxed">
            Booth {booth?.code} tetap berstatus Tersedia di denah selama tahap review. Pengaju lain masih bisa mengajukan booth yang sama; jika proposal lain disetujui lebih dulu, pengajuanmu ditolak otomatis.
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-[#151412] p-5 lg:col-span-5">
          <h3 className="font-display text-sm font-bold text-ink">Ringkasan pengajuan</h3>
          <dl className="mt-3 divide-y divide-line text-xs">
            <div className="flex justify-between py-2">
              <dt className="text-muted">Harga dikunci</dt>
              <dd className="font-semibold text-ink">{rupiah(app.price_snapshot)}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-muted">Kategori</dt>
              <dd className="font-semibold text-ink">{app.category}</dd>
            </div>
            <div className="flex justify-between gap-3 py-2">
              <dt className="text-muted">Proposal</dt>
              <dd className="truncate font-semibold text-ink">{namaFile}</dd>
            </div>
          </dl>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              type="button"
              varian="secondary"
              size="sm"
              onClick={() => bukaFilePrivat(BUCKET.PROPOSAL, app.proposal_path, setGalat)}
            >
              <Icon name="eye" size={14} /> Lihat proposal
            </Button>
            <Button
              type="button"
              varian="danger"
              size="sm"
              onClick={() => setModalTarik(true)}
            >
              Tarik pengajuan
            </Button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={modalTarik}
        onClose={() => setModalTarik(false)}
        onConfirm={tarik}
        loading={loading}
        destructive
        title={`Tarik pengajuan booth ${booth?.code || ''}?`}
        description={`Pengajuanmu keluar dari antrean review dan tidak bisa dikembalikan.${
          ev?.registration_closes_at
            ? ` Kamu tetap bisa mengajukan booth lain selama pendaftaran buka sampai ${tanggalPendek(ev.registration_closes_at)}.`
            : ''
        }`}
        confirmLabel="Tarik pengajuan"
        cancelLabel="Batal"
      />
    </div>
  )
}

// ---------------- Blok Dibatalkan / Lewat Tenggat (D22) ----------------

function BlokDibatalkan({ app }) {
  const ev = satu(app.events)
  const booth = satu(app.booths)
  const now = useWaktuSekarang(60000)
  const otomatis = Boolean(app.cancel_reason?.toLowerCase().includes('dibatalkan otomatis'))
  const mundur = app.status === 'resigned'
  const masihBuka =
    ev?.status === 'published' &&
    ev?.registration_closes_at &&
    now !== null &&
    now < new Date(ev.registration_closes_at).getTime()

  return (
    <div className="space-y-4">
      <Alert
        warna="bad"
        judul={
          mundur
            ? 'Kamu mengundurkan diri dari reservasi ini'
            : otomatis
              ? 'Reservasi dibatalkan otomatis karena lewat tenggat'
              : 'Reservasi dibatalkan'
        }
      >
        <p>
          {otomatis
            ? `${app.cancel_reason} — tenggat pembayaran terlewati dan sistem membatalkan otomatis (pengecekan tiap 5 menit) agar booth ${booth?.code || ''} kembali sesuai aturan.`
            : app.cancel_reason || 'Reservasi tidak dilanjutkan.'}
        </p>
        {masihBuka && (
          <p className="mt-1.5 flex items-center gap-1.5 font-medium">
            <Icon name="clock" size={14} />
            <span>Kamu masih bisa mengajukan booth lain selama pendaftaran buka sampai {tanggalPendek(ev.registration_closes_at)}.</span>
          </p>
        )}
      </Alert>

      {otomatis && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-line bg-[#151412] p-5">
            <h3 className="font-display text-base font-bold text-ink">Kenapa dibatalkan?</h3>
            <p className="mt-2 text-xs leading-relaxed text-ink-2">
              Setelah proposal disetujui, booth ditahan untukmu selama 2×24 jam. Sistem mengecek tenggat tiap 5 menit dan membatalkan otomatis jika bukti transfer belum masuk supaya booth bisa dipakai tenant lain. Kalau kamu sudah terlanjur transfer, segera hubungi panitia dengan bukti transfermu.
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-2xl border border-line bg-[#151412] p-5">
            <div>
              <h3 className="font-display text-base font-bold text-ink">Cari booth tersedia</h3>
              <p className="mt-2 text-xs leading-relaxed text-ink-2">
                Buka kembali denah {ev?.name || 'acara'} untuk melihat booth yang masih kosong.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {ev?.slug && (
                <ButtonLink href={`/acara/${ev.slug}`} size="sm">
                  Pilih booth lain
                </ButtonLink>
              )}
              {ev?.contact_whatsapp && (
                <a
                  href={linkWa(ev.contact_whatsapp)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 items-center justify-center rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold text-ink hover:border-primary/45"
                >
                  Hubungi panitia
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------- Kartu Pengajuan Utama ----------------

function KartuPengajuan({ app, segar, namaPemilik, emailPemilik }) {
  const ev = satu(app.events)
  const booth = satu(app.booths)
  const fb = satu(app.event_feedback)
  const ukuran = ukuranBoothDariEmbed(booth, ev)

  const chipStatus =
    app.status === 'confirmed'
      ? 'filled'
      : ['awaiting_payment', 'payment_review'].includes(app.status)
        ? 'booked'
        : 'available'

  const [galatProposal, setGalatProposal] = useState('')
  const pakaiStepper5 = ['submitted', 'awaiting_payment', 'payment_review'].includes(app.status)
  const acaraSelesaiTerkonfirmasi = app.status === 'confirmed' && ev?.status === 'finished'

  return (
    <Card className="p-5 sm:p-6">
      {/* Header Kartu */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <BoothChip code={booth?.code || '—'} ukuran={ukuran} status={chipStatus} />
          <div>
            <Link
              href={ev?.slug ? `/acara/${ev.slug}` : '/acara'}
              className="font-display text-xl font-extrabold text-ink hover:text-primary"
            >
              {ev?.name || 'Acara'} · Booth {booth?.code}
            </Link>
            <p className="mt-0.5 text-xs text-ink-2 sm:text-sm">
              {app.business_name} · dikirim {tanggalPendek(app.created_at)}
              {app.decided_at && app.status === 'awaiting_payment'
                ? `, disetujui ${tanggalJam(app.decided_at)}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {app.proposal_path && app.status !== 'submitted' && (
            <button
              type="button"
              onClick={() => bukaFilePrivat(BUCKET.PROPOSAL, app.proposal_path, setGalatProposal)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-[#151412] px-3 text-xs font-medium text-ink-2 hover:border-primary/45 hover:text-ink"
            >
              <Icon name="file" size={13} /> Proposal
            </button>
          )}
          <StatusBadge peta={STATUS_PENGAJUAN} status={app.status} />
          {acaraSelesaiTerkonfirmasi && !fb && (
            <ButtonLink href={`/pengajuan/${app.id}/feedback`} varian="secondary" size="sm">
              Beri feedback
            </ButtonLink>
          )}
        </div>
      </div>
      {galatProposal && <Alert warna="bad" className="mt-3">{galatProposal}</Alert>}

      {/* 5-Step Progress Tracker untuk siklus aktif (D05 & D11) */}
      {pakaiStepper5 && (
        <div className="mt-5 border-t border-line pt-5">
          <StepTracker
            steps={[
              { label: 'Dikirim', meta: tanggalPendek(app.created_at) },
              {
                label: app.status === 'submitted' ? 'Review Ketua' : 'Disetujui',
                meta: app.decided_at ? tanggalPendek(app.decided_at) : undefined,
              },
              { label: 'Pembayaran' },
              { label: 'Verifikasi' },
              { label: 'Terkonfirmasi' },
            ]}
            currentIndex={stepUtamaIndex(app.status)}
          />
        </div>
      )}

      {/* Isi per Status */}
      <div className="mt-5 border-t border-line pt-5">
        {app.status === 'submitted' && <BlokMenungguReview app={app} segar={segar} />}

        {app.status === 'awaiting_payment' && <BlokPembayaran app={app} segar={segar} />}

        {app.status === 'payment_review' && (
          <div className="space-y-4">
            <Alert warna="info" judul="Pembayaran sedang diverifikasi panitia">
              Bukti transfermu sudah diterima dan sedang diperiksa. Surat konfirmasi akan otomatis terbit begitu pembayaran disetujui.
            </Alert>
            <RiwayatBuktiBayar
              proofs={[...(app.payment_proofs || [])].sort(
                (a, b) => new Date(b.uploaded_at) - new Date(a.uploaded_at)
              )}
            />
          </div>
        )}

        {app.status === 'confirmed' && (
          <div className="space-y-4">
            {acaraSelesaiTerkonfirmasi && !fb && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/35 bg-primary-soft/55 px-5 py-4">
                <div>
                  <p className="font-display text-sm font-bold text-ink">
                    Acara selesai · Bagikan penilaianmu
                  </p>
                  <p className="mt-0.5 text-xs text-ink-2">
                    Ceritakan keramaian sekitar booth dan fasilitas {ev?.name} untuk evaluasi panitia.
                  </p>
                </div>
                <ButtonLink href={`/pengajuan/${app.id}/feedback`} size="sm">
                  Beri feedback
                </ButtonLink>
              </div>
            )}
            {acaraSelesaiTerkonfirmasi && fb && (
              <Alert warna="ok" judul="Feedback acara sudah terkirim">
                Terima kasih atas penilaianmu ({fb.crowd_rating}/5 keramaian, {fb.location_rating}/5 lokasi, {fb.management_rating}/5 pengelolaan).
              </Alert>
            )}
            <BlokSuratKonfirmasi
              app={app}
              namaPemilik={namaPemilik}
              emailPemilik={emailPemilik}
            />
          </div>
        )}

        {(app.status === 'awaiting_refund' || app.status === 'refunded') && (
          <BlokRefund app={app} segar={segar} />
        )}

        {app.status === 'rejected' && (
          <div className="space-y-3">
            <Alert warna="bad" judul="Pengajuan belum disetujui Ketua">
              Alasan: {app.rejected_reason || 'Tidak ada catatan tambahan.'}{' '}
              {ev?.status === 'published' && 'Kamu bisa mencoba mengajukan booth lain selama pendaftaran masih buka.'}
            </Alert>
            {ev?.status === 'published' && ev?.slug && (
              <ButtonLink href={`/acara/${ev.slug}`} varian="secondary" size="sm">
                Lihat booth lain di {ev.name}
              </ButtonLink>
            )}
          </div>
        )}

        {app.status === 'withdrawn' && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-2">
            <span>Kamu menarik pengajuan ini dari antrean review.</span>
            {ev?.status === 'published' && ev?.slug && (
              <ButtonLink href={`/acara/${ev.slug}`} varian="secondary" size="sm">
                Pilih booth lagi
              </ButtonLink>
            )}
          </div>
        )}

        {['cancelled', 'resigned'].includes(app.status) && <BlokDibatalkan app={app} />}
      </div>
    </Card>
  )
}

// ---------------- Halaman Utama Pengajuan Saya ----------------

export default function PengajuanSaya({
  awal,
  userId,
  namaPemilik,
  emailPemilik,
  acaraBuka,
  ketersediaanAcara,
}) {
  const router = useRouter()
  const [apps, setApps] = useState(awal)
  const [galatSegar, setGalatSegar] = useState(false)
  const [tabFilter, setTabFilter] = useState('semua') // 'semua' | 'aktif' | 'riwayat'

  const segar = useCallback(async () => {
    const { data, error } = await createClient()
      .from('applications')
      .select(SELECT_PENGAJUAN)
      .eq('tenant_id', userId)
      .order('created_at', { ascending: false })
    setGalatSegar(Boolean(error))
    if (data) setApps(data)
  }, [userId])

  useEffect(() => {
    const supabase = createClient()
    const ch = supabase
      .channel(`pengajuan-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'applications', filter: `tenant_id=eq.${userId}` }, segar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_proofs' }, segar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'booth_designs' }, segar)
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [userId, segar])

  const { aktifList, riwayatList } = useMemo(() => {
    const aktif = []
    const riwayat = []
    for (const a of apps) {
      const ev = satu(a.events)
      const selesaiTanpaTindakan =
        a.status === 'confirmed' && ev?.status === 'finished' && Boolean(satu(a.event_feedback))
      if (STATUS_AKTIF_TAB.includes(a.status) && !selesaiTanpaTindakan) {
        aktif.push(a)
      } else {
        riwayat.push(a)
      }
    }
    return { aktifList: aktif, riwayatList: riwayat }
  }, [apps])

  // Empty state (D16 · Pengajuan Saya kosong)
  if (apps.length === 0) {
    return (
      <Layout title="Pengajuan Saya">
        <EmptyState
          eyebrow="Pengajuan Saya"
          title="Kamu belum mengajukan booth."
          description="Pilih acara yang sedang buka, klik booth hijau di denah, lalu kirim proposal. Statusnya akan muncul di sini."
          actions={
            <>
              <ButtonLink href="/acara" size="lg">
                Cari booth di denah
              </ButtonLink>
              <ButtonLink href="/#cara-menyewa" varian="secondary" size="lg">
                Cara menyewa
              </ButtonLink>
            </>
          }
        >
          {acaraBuka.length > 0 && (
            <div className="mt-10 grid w-full max-w-xl gap-3 sm:grid-cols-2">
              {acaraBuka.map((ev) => {
                const bln = new Intl.DateTimeFormat('id-ID', {
                  month: 'short',
                  timeZone: 'Asia/Jakarta',
                }).format(new Date(ev.start_date))
                const tgl1 = new Date(ev.start_date).getUTCDate()
                const tgl2 = ev.end_date ? new Date(ev.end_date).getUTCDate() : tgl1
                return (
                  <Link
                    key={ev.id}
                    href={`/acara/${ev.slug}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5 text-left transition hover:border-primary/45"
                  >
                    <div className="flex items-center gap-3">
                      <div className="rounded-xl bg-primary-soft px-3 py-2 text-center">
                        <p className="font-display text-sm font-extrabold text-ink">
                          {tgl1 !== tgl2 ? `${tgl1}–${tgl2}` : tgl1}
                        </p>
                        <p className="text-[10px] text-muted">{bln}</p>
                      </div>
                      <div>
                        <p className="text-sm font-bold text-ink">{ev.name}</p>
                        <p className="text-xs text-tersedia-ink">
                          {ketersediaanAcara[ev.id] ?? 0} booth tersedia
                        </p>
                      </div>
                    </div>
                    <Icon name="chevron" size={16} className="text-muted" />
                  </Link>
                )
              })}
            </div>
          )}
        </EmptyState>
      </Layout>
    )
  }

  return (
    <Layout title="Pengajuan Saya">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>Tenant{namaPemilik ? ` · ${namaPemilik}` : ''}</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
            Pengajuan Saya
          </h1>
        </div>

        {/* Segmented Aktif / Riwayat pills (D05) */}
        <div className="inline-flex rounded-full border border-line bg-surface p-1">
          {[
            { id: 'semua', label: `Semua (${apps.length})` },
            { id: 'aktif', label: `Aktif (${aktifList.length})` },
            { id: 'riwayat', label: `Riwayat (${riwayatList.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTabFilter(t.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                tabFilter === t.id ? 'bg-surface-2 text-ink shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {galatSegar && (
        <Alert warna="warn" className="mt-5">
          Status terbaru belum bisa dimuat. Yang tampil adalah data terakhir, muat ulang halaman untuk mencoba lagi.
        </Alert>
      )}
      {router.query.baru && (
        <div className="mt-5">
          <Alert warna="ok" judul="Pengajuan berhasil dikirim">
            Panitia akan meninjau proposalmu. Status terbaru selalu diperbarui otomatis di halaman ini.
          </Alert>
        </div>
      )}
      {router.query.feedback && (
        <div className="mt-5">
          <Alert warna="ok" judul="Terima kasih atas penilaianmu!">
            Feedback acara sudah tersimpan untuk bahan evaluasi Ketua Acara.
          </Alert>
        </div>
      )}

      {/* Bagian Aktif */}
      {tabFilter !== 'riwayat' && aktifList.length > 0 && (
        <section className="mt-6 space-y-5">
          {aktifList.map((a) => (
            <KartuPengajuan
              key={a.id}
              app={a}
              segar={segar}
              namaPemilik={namaPemilik}
              emailPemilik={emailPemilik}
            />
          ))}
        </section>
      )}

      {tabFilter === 'aktif' && aktifList.length === 0 && (
        <Card className="mt-6 text-center">
          <p className="text-sm text-ink-2">Tidak ada pengajuan yang sedang aktif saat ini.</p>
          <ButtonLink href="/acara" size="sm" className="mt-4">
            Cari acara baru
          </ButtonLink>
        </Card>
      )}

      {/* Bagian Riwayat (D05) */}
      {tabFilter !== 'aktif' && riwayatList.length > 0 && (
        <section className="mt-10 space-y-4">
          {tabFilter === 'semua' && aktifList.length > 0 && (
            <h2 className="font-display text-xl font-bold text-ink">Riwayat</h2>
          )}
          {riwayatList.map((a) => (
            <KartuPengajuan
              key={a.id}
              app={a}
              segar={segar}
              namaPemilik={namaPemilik}
              emailPemilik={emailPemilik}
            />
          ))}
        </section>
      )}
    </Layout>
  )
}
