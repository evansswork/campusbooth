// D20 · Halaman tidak ditemukan (404).
import Layout from '@/components/Layout'
import { ButtonLink } from '@/components/ui'

export default function HalamanTidakDitemukan() {
  return (
    <Layout title="404 · Halaman tidak ditemukan">
      <div className="mx-auto flex max-w-2xl flex-col items-center py-14 text-center sm:py-20">
        <div
          aria-hidden="true"
          className="font-display text-[120px] leading-none font-extrabold tracking-tight text-transparent select-none [-webkit-text-stroke:1.75px_#C9A97A] sm:text-[184px]"
        >
          404
        </div>
        <p className="mt-4 text-[11px] font-semibold tracking-[0.24em] text-primary uppercase">
          Booth ini tidak ada di denah
        </p>
        <h1 className="mt-3 font-display text-2xl leading-snug font-extrabold text-ink sm:text-3xl">
          Halaman yang kamu cari sudah dipindah atau acaranya sudah selesai.
        </h1>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/" size="lg">
            Ke beranda
          </ButtonLink>
          <ButtonLink href="/acara" varian="secondary" size="lg">
            Lihat acara yang buka
          </ButtonLink>
        </div>
      </div>
    </Layout>
  )
}
