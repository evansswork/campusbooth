// Rute /pengajuan/[id]/refund (sesuai Figma 06 · Handoff ke kode -> D09 · Menunggu refund).
import Link from 'next/link'
import { useCallback, useState } from 'react'
import Layout from '@/components/Layout'
import { Alert, BoothChip, ButtonLink, Card, Eyebrow, Icon, StatusBadge } from '@/components/ui'
import { BlokRefund, SELECT_PENGAJUAN, satu, ukuranBoothDariEmbed } from '@/components/PengajuanBlok'
import { createClient } from '@/lib/supabase/component'
import { dataWajib } from '@/lib/supabase/hasil'
import { requireUser } from '@/lib/supabase/require-user'
import { rupiah, tanggalPendek } from '@/lib/format'
import { STATUS_PENGAJUAN } from '@/lib/label'

export async function getServerSideProps(context) {
  const auth = await requireUser(context)
  if (auth.redirect) return auth

  const appRes = await auth.supabase
    .from('applications')
    .select(SELECT_PENGAJUAN)
    .eq('id', context.params.id)
    .maybeSingle()
  const app = dataWajib(appRes, 'pengajuan')

  if (!app) return { notFound: true }
  return { props: { awal: app } }
}

export default function HalamanRefund({ awal }) {
  const [app, setApp] = useState(awal)
  const [galatSegar, setGalatSegar] = useState(false)
  const ev = satu(app.events)
  const booth = satu(app.booths)

  const segar = useCallback(async () => {
    const { data, error } = await createClient()
      .from('applications')
      .select(SELECT_PENGAJUAN)
      .eq('id', app.id)
      .maybeSingle()
    setGalatSegar(Boolean(error))
    if (data) setApp(data)
  }, [app.id])

  const ukuran = ukuranBoothDariEmbed(booth, ev)

  return (
    <Layout title={`Refund · Booth ${booth?.code || ''}`} lebar="max-w-5xl">
      <Link
        href="/pengajuan"
        className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2 hover:text-primary sm:text-sm"
      >
        <Icon name="back" size={15} />
        <span>Pengajuan Saya</span>
      </Link>

      <div className="mt-4">
        <Eyebrow>Acara Dibatalkan</Eyebrow>
        <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
          Pengembalian Dana Booth {booth?.code}
        </h1>
      </div>

      {galatSegar && (
        <Alert warna="warn" className="mt-5">
          Data tersimpan, tetapi status terbaru belum bisa dimuat. Muat ulang halaman ini.
        </Alert>
      )}

      <Card className="mt-6 p-5 sm:p-7">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
          <div className="flex items-start gap-3.5">
            <BoothChip code={booth?.code || '—'} ukuran={ukuran} status="filled" />
            <div>
              <h2 className="font-display text-xl font-extrabold text-ink">
                {ev?.name} · Booth {booth?.code}
              </h2>
              <p className="mt-0.5 text-xs text-ink-2 sm:text-sm">
                {app.business_name} · dibayar {rupiah(app.amount ?? app.price_snapshot)}
                {app.verified_at ? ` pada ${tanggalPendek(app.verified_at)}` : ''}
              </p>
            </div>
          </div>
          <StatusBadge peta={STATUS_PENGAJUAN} status={app.status} />
        </div>

        {['awaiting_refund', 'refunded'].includes(app.status) ? (
          <BlokRefund app={app} segar={segar} />
        ) : (
          <div className="space-y-4">
            <Alert warna="info" judul="Tidak ada proses refund pada pengajuan ini">
              Pengembalian dana hanya berlaku jika acara dibatalkan panitia pada reservasi yang sudah terkonfirmasi.
            </Alert>
            <ButtonLink href="/pengajuan" varian="secondary">
              Kembali ke Pengajuan Saya
            </ButtonLink>
          </div>
        )}
      </Card>
    </Layout>
  )
}
