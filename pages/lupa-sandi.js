import Link from 'next/link'
import { useEffect, useState } from 'react'
import { AuthShell } from '@/components/Layout'
import { Alert, Button, Field, Input } from '@/components/ui'
import { createClient } from '@/lib/supabase/component'

export default function LupaSandi() {
  const [email, setEmail] = useState('')
  const [galat, setGalat] = useState('')
  const [terkirimKe, setTerkirimKe] = useState('')
  const [loading, setLoading] = useState(false)
  const [jeda, setJeda] = useState(0)

  useEffect(() => {
    if (jeda <= 0) return
    const t = setInterval(() => setJeda((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(t)
  }, [jeda])

  async function kirim(e) {
    e.preventDefault()
    if (jeda > 0) return
    setGalat('')
    setLoading(true)
    const alamat = email.trim()
    // Link di email membuka /api/auth/confirm -> /atur-ulang-sandi
    const { error } = await createClient().auth.resetPasswordForEmail(alamat)
    setLoading(false)
    if (error) return setGalat(error.message)
    setTerkirimKe(alamat)
    setJeda(60)
  }

  return (
    <AuthShell
      title="Atur ulang kata sandi"
      subtitle="Masukkan email akunmu. Kami kirim tautan untuk membuat kata sandi baru."
      variant="login"
    >
      <form onSubmit={kirim} className="space-y-4">
        {galat && <Alert warna="bad">{galat}</Alert>}

        <Field label="Email">
          <Input
            type="email"
            required
            placeholder="rina.saputri@gmail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </Field>

        <Button type="submit" size="lg" className="w-full" loading={loading} disabled={jeda > 0}>
          {jeda > 0 ? `Kirim ulang setelah ${jeda} detik` : 'Kirim tautan atur ulang'}
        </Button>

        {terkirimKe && (
          <Alert warna="ok" judul={`Tautan dikirim ke ${terkirimKe}`}>
            Berlaku 30 menit. Belum masuk? Cek folder spam atau kirim ulang setelah 1 menit.
          </Alert>
        )}

        <p className="pt-2 text-center text-sm text-muted">
          Ingat kata sandimu?{' '}
          <Link href="/masuk" className="font-semibold text-ink hover:text-primary">
            Masuk
          </Link>
        </p>
      </form>
    </AuthShell>
  )
}
