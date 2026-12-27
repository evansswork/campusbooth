// Rute /pengajuan/[id]/surat (sesuai Figma 06 · Handoff ke kode -> D06 · Reservasi terkonfirmasi).
import Link from 'next/link'
import Layout from '@/components/Layout'
import { Alert, ButtonLink, Card, Eyebrow, Icon } from '@/components/ui'
import { BlokSuratKonfirmasi, SELECT_PENGAJUAN, satu } from '@/components/PengajuanBlok'
import { dataWajib } from '@/lib/supabase/hasil'
import { requireUser } from '@/lib/supabase/require-user'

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

  // Ketua dan panitia verifikasi juga bisa membuka halaman ini, jadi nama di surat
  // diambil dari tenant pemilik pengajuan, bukan dari akun yang sedang login.
  const profRes = await auth.supabase.from('profiles').select('full_name').eq('id', app.tenant_id).maybeSingle()
  return {
    props: {
      app,
      namaPemilik: dataWajib(profRes, 'profil tenant')?.full_name || '',
      emailPemilik: app.tenant_id === auth.claims.sub ? auth.claims.email || '' : '',
    },
  }
}

export default function HalamanSurat({ app, namaPemilik, emailPemilik }) {
  const ev = satu(app.events)
  const booth = satu(app.booths)

  return (
    <Layout title={`Surat Konfirmasi · Booth ${booth?.code || ''}`}>
      <Link
        href="/pengajuan"
        className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2 hover:text-primary sm:text-sm"
      >
        <Icon name="back" size={15} />
        <span>Pengajuan Saya</span>
      </Link>

      <div className="mt-4">
        <Eyebrow>Reservasi Terkonfirmasi</Eyebrow>
        <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
          Surat Konfirmasi · Booth {booth?.code}
        </h1>
        <p className="mt-1 text-sm text-ink-2">
          {app.business_name} · {ev?.name}
        </p>
      </div>

      <div className="mt-6">
        {app.status === 'confirmed' ? (
          <Card className="p-5 sm:p-7">
            <BlokSuratKonfirmasi
              app={app}
              namaPemilik={namaPemilik}
              emailPemilik={emailPemilik}
            />
          </Card>
        ) : (
          <Card className="space-y-4">
            <Alert warna="warn" judul="Surat konfirmasi belum tersedia">
              Surat konfirmasi hanya diterbitkan untuk reservasi yang pembayarannya sudah diverifikasi.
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
