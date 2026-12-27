// Galat server (termasuk data yang gagal dimuat dari database) dan galat di browser.
// Sengaja bukan pages/500.js: halaman itu statis, dan karena next.config punya rewrites,
// browser mencocokkan ulang alamatnya lalu merender halaman asal tanpa props sampai crash.
import Layout from '@/components/Layout'
import { ButtonLink } from '@/components/ui'

export default function HalamanGalat() {
  return (
    <Layout title="Halaman belum bisa dimuat">
      <div className="mx-auto flex max-w-2xl flex-col items-center py-14 text-center sm:py-20">
        <p className="text-[11px] font-semibold tracking-[0.24em] text-primary uppercase">Ada gangguan</p>
        <h1 className="mt-3 font-display text-2xl leading-snug font-extrabold text-ink sm:text-3xl">
          Halaman ini belum bisa dimuat.
        </h1>
        <p className="mt-3 text-sm text-ink-2">
          Muat ulang halaman ini beberapa saat lagi.
        </p>
        <div className="mt-7">
          <ButtonLink href="/" size="lg">
            Ke beranda
          </ButtonLink>
        </div>
      </div>
    </Layout>
  )
}

// Membuat halaman ini dirender per permintaan, bukan statis
HalamanGalat.getInitialProps = ({ res, err }) => ({
  statusCode: res?.statusCode ?? err?.statusCode ?? 500,
})
