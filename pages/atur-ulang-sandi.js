import Link from 'next/link'
import { useRouter } from 'next/router'
import { useState } from 'react'
import { AuthShell } from '@/components/Layout'
import { Alert, Button, Field, Input } from '@/components/ui'
import { createClient } from '@/lib/supabase/component'
import { requireUser } from '@/lib/supabase/require-user'

// User sampai di sini lewat link email (/api/auth/confirm), jadi sudah punya sesi aktif.
export async function getServerSideProps(context) {
  const auth = await requireUser(context)
  if (auth.redirect) {
    return { redirect: { destination: '/masuk?error=tautan_tidak_valid', permanent: false } }
  }
  return { props: { email: auth.claims.email ?? '' } }
}

export default function AturUlangSandi({ email }) {
  const router = useRouter()
  const [sandi, setSandi] = useState('')
  const [ulang, setUlang] = useState('')
  const [galat, setGalat] = useState('')
  const [berhasil, setBerhasil] = useState(false)
  const [loading, setLoading] = useState(false)

  async function kirim(e) {
    e.preventDefault()
    setGalat('')
    if (sandi.length < 8) return setGalat('Kata sandi minimal 8 karakter.')
    if (sandi !== ulang) return setGalat('Konfirmasi kata sandi tidak sama.')
    setLoading(true)
    const { error } = await createClient().auth.updateUser({ password: sandi })
    setLoading(false)
    if (error) {
      return setGalat(
        error.code === 'same_password' ? 'Kata sandi baru harus berbeda dari yang lama.' : error.message
      )
    }
    setBerhasil(true)
    setTimeout(() => router.push('/pengajuan'), 1800)
  }

  return (
    <AuthShell
      title="Buat kata sandi baru"
      subtitle={email ? `Mengatur kata sandi baru untuk ${email}.` : 'Masukkan kata sandi baru untuk akun kamu.'}
      variant="login"
    >
      {berhasil ? (
        <div className="space-y-4">
          <Alert warna="ok" judul="Kata sandi berhasil diperbarui">
            Mengarahkan ke Pengajuan Saya…
          </Alert>
          <Link href="/pengajuan" className="block text-center text-sm font-semibold text-primary hover:underline">
            Lanjut sekarang →
          </Link>
        </div>
      ) : (
        <form onSubmit={kirim} className="space-y-4">
          {galat && <Alert warna="bad">{galat}</Alert>}
          <Field label="Kata sandi baru" hint="Minimal 8 karakter.">
            <Input
              type="password"
              required
              placeholder="••••••••••"
              value={sandi}
              onChange={(e) => setSandi(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Konfirmasi kata sandi baru">
            <Input
              type="password"
              required
              placeholder="••••••••••"
              value={ulang}
              onChange={(e) => setUlang(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={loading}>
            Simpan kata sandi baru
          </Button>
        </form>
      )}
    </AuthShell>
  )
}
