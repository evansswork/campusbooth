// D21 & M08 · Kotak Masuk Notifikasi.
import Link from 'next/link'
import { useMemo, useState, useSyncExternalStore } from 'react'
import Layout from '@/components/Layout'
import { ButtonLink, Card, Eyebrow, Icon } from '@/components/ui'
import { dataWajib } from '@/lib/supabase/hasil'
import { requireUser } from '@/lib/supabase/require-user'
import {
  ambilNotifDibaca,
  labelWaktuRelatif,
  simpanNotifDibaca,
  susunNotifikasi,
} from '@/lib/notifikasi'

const KOSONG_DIBACA = {}
let cacheRaw = null
let cacheObj = KOSONG_DIBACA

function snapshotNotifDibaca() {
  if (typeof window === 'undefined') return KOSONG_DIBACA
  try {
    const raw = window.localStorage.getItem('cb_notif_dibaca_v1') || ''
    if (raw !== cacheRaw) {
      cacheRaw = raw
      cacheObj = raw ? JSON.parse(raw) || KOSONG_DIBACA : KOSONG_DIBACA
    }
    return cacheObj
  } catch {
    return KOSONG_DIBACA
  }
}

function subscribeNotifDibaca(cb) {
  window.addEventListener('storage', cb)
  window.addEventListener('cb-notif-update', cb)
  return () => {
    window.removeEventListener('storage', cb)
    window.removeEventListener('cb-notif-update', cb)
  }
}

export async function getServerSideProps(context) {
  const auth = await requireUser(context)
  if (auth.redirect) return auth

  const uid = auth.claims.sub
  const [appRes, memRes] = await Promise.all([
    auth.supabase
      .from('applications')
      .select(
        'id, event_id, status, business_name, amount, price_snapshot, payment_deadline, reservation_number, rejected_reason, cancel_reason, refund_bank, refunded_at, decided_at, verified_at, created_at, updated_at, events(name, slug, status), booths(code), payment_proofs(id, status, rejected_reason, resubmit_deadline, uploaded_at, reviewed_at), booth_designs(reset_at, reset_reason), event_feedback(id)'
      )
      .eq('tenant_id', uid)
      .order('updated_at', { ascending: false }),
    auth.supabase
      .from('event_members')
      .select('event_id, role, can_edit_map, can_verify_payment, created_at, events(id, name, slug, status)')
      .eq('user_id', uid),
  ])

  const notifs = susunNotifikasi({
    applications: dataWajib(appRes, 'pengajuan') ?? [],
    memberships: dataWajib(memRes, 'peran panitia') ?? [],
  })

  return { props: { notifs, serverNow: Date.now() } }
}

const DOT = {
  tersedia: 'bg-tersedia',
  dipesan: 'bg-dipesan',
  danger: 'bg-danger',
  info: 'bg-info',
  gold: 'bg-primary',
}

export default function HalamanNotifikasi({ notifs, serverNow }) {
  const dibaca = useSyncExternalStore(subscribeNotifDibaca, snapshotNotifDibaca, () => KOSONG_DIBACA)
  const [filter, setFilter] = useState('semua') // 'semua' | 'belum'

  function tandaiSemua() {
    const baru = { ...ambilNotifDibaca() }
    for (const n of notifs) baru[n.id] = true
    simpanNotifDibaca(baru)
    window.dispatchEvent(new Event('cb-notif-update'))
  }

  function tandaiSatu(id) {
    const baru = { ...ambilNotifDibaca(), [id]: true }
    simpanNotifDibaca(baru)
    window.dispatchEvent(new Event('cb-notif-update'))
  }

  const belumCount = notifs.filter((n) => !dibaca[n.id]).length
  const tersaring = useMemo(
    () => (filter === 'belum' ? notifs.filter((n) => !dibaca[n.id]) : notifs),
    [notifs, filter, dibaca]
  )

  const hariIni = tersaring.filter((n) => serverNow - new Date(n.time || 0).getTime() < 86_400_000)
  const mingguIni = tersaring.filter((n) => serverNow - new Date(n.time || 0).getTime() >= 86_400_000)

  return (
    <Layout title="Notifikasi" lebar="max-w-3xl">
      <Link
        href="/pengajuan"
        className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2 hover:text-primary sm:text-sm"
      >
        <Icon name="back" size={15} />
        <span>Kembali ke Pengajuan Saya</span>
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>Kotak Masuk</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
            Notifikasi
          </h1>
        </div>

        {notifs.length > 0 && belumCount > 0 && (
          <button
            type="button"
            onClick={tandaiSemua}
            className="text-xs font-semibold text-ink-2 hover:text-primary"
          >
            Tandai semua dibaca
          </button>
        )}
      </div>

      {/* Filter Pills (M08) */}
      <div className="mt-6 inline-flex rounded-full border border-line bg-surface p-1">
        <button
          type="button"
          onClick={() => setFilter('semua')}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
            filter === 'semua' ? 'bg-primary text-[#131312]' : 'text-ink-2 hover:text-ink'
          }`}
        >
          Semua
        </button>
        <button
          type="button"
          onClick={() => setFilter('belum')}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
            filter === 'belum' ? 'bg-primary text-[#131312]' : 'text-ink-2 hover:text-ink'
          }`}
        >
          Belum dibaca {belumCount}
        </button>
      </div>

      {tersaring.length === 0 ? (
        <Card className="mt-6 py-12 text-center">
          <div className="mx-auto mb-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-surface-2 text-muted">
            <Icon name="bell" size={20} />
          </div>
          <p className="font-display text-base font-bold text-ink">
            {filter === 'belum' ? 'Semua notifikasi sudah dibaca' : 'Belum ada notifikasi'}
          </p>
          <p className="mt-1 text-xs text-muted">
            Pembaruan status proposal, tenggat pembayaran, dan undangan peran panitia akan muncul di sini.
          </p>
        </Card>
      ) : (
        <div className="mt-6 space-y-6">
          {[
            { judul: 'Hari ini', daftar: hariIni },
            { judul: 'Sebelumnya', daftar: mingguIni },
          ]
            .filter((grup) => grup.daftar.length > 0)
            .map((grup) => (
              <section key={grup.judul}>
                <h2 className="mb-2.5 text-[11px] font-semibold tracking-[0.2em] text-muted uppercase">
                  {grup.judul}
                </h2>
                <div className="overflow-hidden divide-y divide-line rounded-2xl border border-line bg-surface">
                  {grup.daftar.map((n) => {
                    const belum = !dibaca[n.id]
                    return (
                      <div
                        key={n.id}
                        className={`flex items-start gap-3.5 px-5 py-4 transition ${
                          belum ? 'bg-primary-soft/35' : ''
                        }`}
                      >
                        <span
                          className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[n.tone] || 'bg-primary'}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-3">
                            <Link
                              href={n.href}
                              onClick={() => tandaiSatu(n.id)}
                              className="font-display text-sm font-bold text-ink hover:text-primary"
                            >
                              {n.title}
                            </Link>
                            <span className="shrink-0 text-xs text-muted">
                              {labelWaktuRelatif(n.time)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-ink-2 sm:text-sm">
                            {n.body}
                          </p>
                          {n.cta && (
                            <div className="mt-3">
                              <ButtonLink
                                href={n.href}
                                size="pill"
                                className="h-8 px-4 text-xs"
                                onClick={() => tandaiSatu(n.id)}
                              >
                                {n.cta}
                              </ButtonLink>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            ))}
        </div>
      )}
    </Layout>
  )
}
