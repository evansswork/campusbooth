// Rute /pengajuan/[id]/bayar (sesuai Figma 06 · Handoff ke kode -> D05 & M07 · Bayar booth).
import Link from 'next/link'
import { useCallback, useState } from 'react'
import Layout from '@/components/Layout'
import { Alert, ButtonLink, Card, Eyebrow, Icon, StatusBadge } from '@/components/ui'
import { BlokPembayaran, RiwayatBuktiBayar, SELECT_PENGAJUAN, satu } from '@/components/PengajuanBlok'
import { createClient } from '@/lib/supabase/component'
import { dataWajib } from '@/lib/supabase/hasil'
import { requireUser } from '@/lib/supabase/require-user'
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

export default function HalamanBayar({ awal }) {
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

  return (
    <Layout title={`Bayar booth ${booth?.code || ''}`} lebar="max-w-4xl">
      <Link
        href="/pengajuan"
        className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2 hover:text-primary sm:text-sm"
      >
        <Icon name="back" size={15} />
        <span>Kembali ke Pengajuan Saya</span>
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Eyebrow>Pembayaran · {ev?.name || 'Acara'}</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
            Bayar booth {booth?.code}
          </h1>
        </div>
        <StatusBadge peta={STATUS_PENGAJUAN} status={app.status} />
      </div>

      {galatSegar && (
        <Alert warna="warn" className="mt-5">
          Data tersimpan, tetapi status terbaru belum bisa dimuat. Muat ulang halaman ini.
        </Alert>
      )}

      <div className="mt-6">
        {app.status === 'awaiting_payment' ? (
          <Card className="p-5 sm:p-7">
            <BlokPembayaran app={app} segar={segar} modeHalamanPenuh />
          </Card>
        ) : app.status === 'payment_review' ? (
          <Card className="space-y-4">
            <Alert warna="info" judul="Bukti pembayaran sedang diverifikasi panitia">
              Bukti transfer sudah terkirim. Kamu akan menerima surat konfirmasi segera setelah panitia menyetujui pembayaranmu.
            </Alert>
            <RiwayatBuktiBayar
              proofs={[...(app.payment_proofs || [])].sort(
                (a, b) => new Date(b.uploaded_at) - new Date(a.uploaded_at)
              )}
            />
            <ButtonLink href="/pengajuan" varian="secondary">
              Kembali ke Pengajuan Saya
            </ButtonLink>
          </Card>
        ) : app.status === 'confirmed' ? (
          <Card className="space-y-4">
            <Alert warna="ok" judul="Pembayaran sudah terkonfirmasi">
              Surat konfirmasi reservasi booth sudah diterbitkan.
            </Alert>
            <ButtonLink href={`/pengajuan/${app.id}/surat`}>
              Buka Surat Konfirmasi
            </ButtonLink>
          </Card>
        ) : (
          <Card className="space-y-4">
            <Alert warna="warn" judul="Tagihan tidak aktif">
              Halaman pembayaran hanya berlaku saat status pengajuan Menunggu Pembayaran.
            </Alert>
            <ButtonLink href="/pengajuan" varian="secondary">
              Kembali ke Pengajuan Saya
            </ButtonLink>
          </Card>
        )}
      </div>
    </Layout>
  )
}
