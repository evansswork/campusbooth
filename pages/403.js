// D26 · Tidak punya akses (403).
import Layout, { useUser } from '@/components/Layout'
import { ButtonLink } from '@/components/ui'

export default function HalamanTidakBerizin() {
  const user = useUser()
  const nama = user?.user_metadata?.full_name || user?.email || null

  return (
    <Layout title="403 · Tidak punya akses">
      <div className="mx-auto flex max-w-2xl flex-col items-center py-14 text-center sm:py-20">
        <div
          aria-hidden="true"
          className="font-display text-[120px] leading-none font-extrabold tracking-tight text-transparent select-none [-webkit-text-stroke:1.75px_#C9A97A] sm:text-[184px]"
        >
          403
        </div>
        <p className="mt-4 text-[11px] font-semibold tracking-[0.24em] text-primary uppercase">
          Halaman ini membutuhkan izin khusus
        </p>
        <h1 className="mt-3 font-display text-xl leading-snug font-extrabold text-ink sm:text-3xl">
          {nama
            ? `Kamu masuk sebagai ${nama}, namun akunmu tidak memiliki izin untuk membuka halaman ini.`
            : 'Kamu tidak memiliki akses ke halaman ini. Pastikan kamu masuk dengan akun yang memiliki izin.'}
        </h1>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <ButtonLink href={user ? '/pengajuan' : '/'} size="lg">
            {user ? 'Ke Pengajuan Saya' : 'Ke beranda'}
          </ButtonLink>
          <ButtonLink href="/masuk" varian="secondary" size="lg">
            Ganti akun
          </ButtonLink>
        </div>
      </div>
    </Layout>
  )
}
