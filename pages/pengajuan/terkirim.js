// D19 & M06 · Pengajuan terkirim (Konfirmasi pengiriman proposal).
import Layout from '@/components/Layout'
import { ButtonLink, Card, Eyebrow, Icon } from '@/components/ui'
import { dataWajib } from '@/lib/supabase/hasil'
import { requireUser } from '@/lib/supabase/require-user'
import { rupiah, tanggalJam } from '@/lib/format'

export async function getServerSideProps(context) {
  const auth = await requireUser(context)
  if (auth.redirect) return auth

  // Semua isi halaman dari database. Bila pengajuannya tidak ada atau sudah diputuskan,
  // Pengajuan Saya menampilkan status yang sebenarnya.
  const { id } = context.query
  const app =
    typeof id === 'string'
      ? dataWajib(
          await auth.supabase
            .from('applications')
            .select('id, status, business_name, price_snapshot, created_at, events(name, slug), booths(code)')
            .eq('id', id)
            .eq('tenant_id', auth.claims.sub)
            .maybeSingle(),
          'pengajuan'
        )
      : null
  if (app?.status !== 'submitted') {
    return { redirect: { destination: '/pengajuan', permanent: false } }
  }
  return { props: { app } }
}

export default function PengajuanTerkirim({ app }) {
  const ev = Array.isArray(app.events) ? app.events[0] : app.events
  const boothObj = Array.isArray(app.booths) ? app.booths[0] : app.booths

  const usaha = app.business_name
  const kode = boothObj?.code || ''
  const harga = app.price_snapshot
  const slug = ev?.slug || ''
  const waktu = tanggalJam(app.created_at)

  return (
    <Layout title="Pengajuan terkirim">
      <div className="grid items-center gap-10 py-8 lg:grid-cols-12 lg:py-14">
        <div className="space-y-5 lg:col-span-7">
          <div className="grid h-14 w-14 place-items-center rounded-full bg-tersedia text-[#131312]">
            <Icon name="check" size={26} />
          </div>

          <Eyebrow>Pengajuan Terkirim</Eyebrow>

          <h1 className="font-display text-3xl leading-[1.15] font-extrabold text-ink sm:text-5xl">
            Proposal {usaha} untuk booth {kode} sudah masuk antrean.
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-ink-2 sm:text-base">
            Ketua acara biasanya meninjau dalam 1–2 hari. Kamu akan melihat pembaruan status dan notifikasi saat ada keputusan. Belum perlu membayar apa pun.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <ButtonLink href="/pengajuan" size="lg">
              Lihat Pengajuan Saya
            </ButtonLink>
            <ButtonLink href={slug ? `/acara/${slug}` : '/acara'} varian="secondary" size="lg">
              Kembali ke denah
            </ButtonLink>
          </div>
        </div>

        {/* Kartu Timeline Yang Terjadi Berikutnya (D19) */}
        <Card className="p-6 sm:p-7 lg:col-span-5">
          <p className="text-[11px] font-semibold tracking-[0.2em] text-muted uppercase">
            Yang terjadi berikutnya
          </p>
          <ol className="mt-5 space-y-5">
            {[
              {
                dot: 'bg-tersedia',
                garis: 'bg-tersedia/65',
                judul: 'Dikirim',
                ket: waktu,
                terang: true,
              },
              {
                dot: 'bg-primary',
                garis: 'bg-line',
                judul: 'Review Ketua',
                ket: '1–2 hari kerja',
                terang: true,
              },
              {
                dot: 'bg-surface-2 border border-line',
                garis: 'bg-line',
                judul: harga != null ? `Bayar ${rupiah(harga)}` : 'Pembayaran tagihan',
                ket: 'Setelah disetujui, maks 2×24 jam',
                terang: false,
              },
              {
                dot: 'bg-surface-2 border border-line',
                garis: null,
                judul: 'Surat konfirmasi',
                ket: 'Dikirim ke email & siap diunduh PDF',
                terang: false,
              },
            ].map((item) => (
              <li key={item.judul} className="relative flex gap-3.5">
                <div className="flex flex-col items-center">
                  <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${item.dot}`} />
                  {item.garis && <span className={`mt-1 w-[1.5px] flex-1 ${item.garis}`} />}
                </div>
                <div className="pb-1">
                  <p className={`text-sm font-semibold ${item.terang ? 'text-ink' : 'text-ink-2'}`}>
                    {item.judul}
                  </p>
                  <p className="text-xs text-muted">{item.ket}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </Layout>
  )
}
