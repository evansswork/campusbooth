import { useRouter } from 'next/router'
import { useState } from 'react'
import Layout from '@/components/Layout'
import { Button, Card, Eyebrow, Field, Icon, Input } from '@/components/ui'

export default function CekSurat() {
  const router = useRouter()
  const [nomor, setNomor] = useState('')

  function submit(e) {
    e.preventDefault()
    const bersih = nomor.trim()
    if (bersih) router.push(`/verifikasi/${encodeURIComponent(bersih)}`)
  }

  return (
    <Layout title="Verifikasi surat konfirmasi" lebar="max-w-xl">
      <div className="py-6">
        <Card className="p-7 sm:p-8">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Icon name="shield" size={22} />
          </div>
          <Eyebrow>Verifikasi Publik</Eyebrow>
          <h1 className="mt-2 font-display text-2xl font-extrabold text-ink sm:text-3xl">
            Cek keaslian surat konfirmasi
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">
            Masukkan nomor reservasi yang tertera pada Surat Konfirmasi Reservasi Booth atau pindai kode QR pada dokumen PDF.
          </p>

          <form className="mt-6 space-y-4" onSubmit={submit}>
            <Field
              label="Nomor reservasi"
              hint="Format: CB-TAHUN-6DIGIT, contoh CB-2026-900001."
            >
              <Input
                required
                placeholder="CB-2026-900001"
                value={nomor}
                onChange={(e) => setNomor(e.target.value)}
                className="font-mono uppercase"
              />
            </Field>
            <Button type="submit" size="lg" className="w-full">
              Verifikasi surat
            </Button>
          </form>
        </Card>
      </div>
    </Layout>
  )
}
