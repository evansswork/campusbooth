import Link from 'next/link'
import { useRouter } from 'next/router'
import { useState } from 'react'
import { AuthShell } from '@/components/Layout'
import { Alert, Button, Field, Icon, Input } from '@/components/ui'
import { createClient } from '@/lib/supabase/component'
import { PESAN_ERROR_MASUK } from '@/lib/label'

// Hanya path di situs sendiri (cegah open redirect)
const tujuanAman = (n) => (typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') ? n : null)

export async function getServerSideProps(context) {
  return {
    props: {
      kodeErrorAwal: typeof context.query.error === 'string' ? context.query.error : '',
      nextAwal: typeof context.query.next === 'string' ? context.query.next : '',
      daftarAwal: Boolean(context.query.daftar),
    },
  }
}

export default function Masuk({ kodeErrorAwal = '', nextAwal = '', daftarAwal = false }) {
  const router = useRouter()
  const kodeError = (typeof router.query.error === 'string' ? router.query.error : '') || kodeErrorAwal
  const next = (typeof router.query.next === 'string' ? router.query.next : '') || nextAwal
  const daftar = Boolean(router.query.daftar) || daftarAwal
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [ingat, setIngat] = useState(true)
  const [galat, setGalat] = useState('')
  const [loading, setLoading] = useState(false)

  async function kirim(e) {
    e.preventDefault()
    setGalat('')
    setLoading(true)
    const supabase = createClient()
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      setLoading(false)
      return setGalat(
        error.code === 'email_not_confirmed'
          ? 'Email belum dikonfirmasi. Cek inbox kamu untuk tautan konfirmasi.'
          : error.code === 'invalid_credentials'
            ? 'Email atau kata sandi salah.'
            : error.message
      )
    }

    // Sesuai Figma 06 · Handoff ke kode:
    // Kembali ke halaman asal (next). Jika masuk langsung dari /masuk:
    // superadmin -> /admin (jika ada) atau /acara; punya peran Ketua/panitia acara belum Selesai -> /acara/[slug] / /pengajuan; selain itu -> /pengajuan.
    const nextAman = tujuanAman(next)
    if (nextAman) {
      router.replace(nextAman)
      return
    }
    const uid = data?.user?.id
    if (uid) {
      const { data: mem } = await supabase
        .from('event_members')
        .select('role, events(slug, status)')
        .eq('user_id', uid)
        .limit(5)
      const aktif = (mem || []).find((m) => {
        const ev = Array.isArray(m.events) ? m.events[0] : m.events
        return ev && ev.status === 'published'
      })
      const evAktif = aktif && (Array.isArray(aktif.events) ? aktif.events[0] : aktif.events)
      if (evAktif?.slug) {
        router.replace(`/acara/${evAktif.slug}`)
        return
      }
    }
    router.replace('/pengajuan')
  }

  const nextStr = typeof next === 'string' ? next : ''
  const qsNext = nextStr ? `?next=${encodeURIComponent(nextStr)}` : ''

  return (
    <AuthShell
      eyebrow="Selamat datang"
      title="Masuk ke CampusBooth"
      activeTab="masuk"
      variant="login"
      nextQuery={nextStr}
    >
      <form onSubmit={kirim} className="space-y-4">
        {kodeError && <Alert warna="bad">{PESAN_ERROR_MASUK[kodeError] || 'Terjadi kesalahan. Silakan coba lagi.'}</Alert>}
        {daftar && (
          <Alert warna="ok" judul="Pendaftaran berhasil">
            Cek email kamu untuk tautan konfirmasi akun, lalu masuk di sini.
          </Alert>
        )}
        {galat && <Alert warna="bad">{galat}</Alert>}

        <Field label="Email">
          <Input
            type="email"
            required
            autoComplete="email"
            placeholder="rina.saputri@gmail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>

        <Field label="Kata sandi">
          <Input
            type="password"
            required
            autoComplete="current-password"
            placeholder="••••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>

        <div className="flex items-center justify-between gap-3 pt-0.5 text-sm">
          <label className="inline-flex cursor-pointer items-center gap-2 text-ink-2 select-none">
            <input
              type="checkbox"
              checked={ingat}
              onChange={(e) => setIngat(e.target.checked)}
              className="h-4 w-4 rounded border-line bg-surface accent-primary"
            />
            <span>Ingat saya</span>
          </label>
          <Link href="/lupa-sandi" className="font-semibold text-ink hover:text-primary">
            Lupa kata sandi?
          </Link>
        </div>

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Masuk
        </Button>

        {/* Callout info satu akun semua peran (D02 & M10) */}
        <div className="flex items-start gap-3 rounded-2xl border border-info/25 bg-info-soft/90 px-4 py-3.5 text-xs leading-relaxed text-info-ink">
          <Icon name="users" size={17} className="mt-0.5 shrink-0" />
          <p>
            Diundang jadi panitia? Masuk dengan email yang didaftarkan Ketua. Izinmu (edit denah atau verifikasi bayar) muncul otomatis.
          </p>
        </div>

        <p className="pt-2 text-center text-sm text-muted">
          Belum punya akun?{' '}
          <Link href={`/daftar${qsNext}`} className="font-semibold text-ink hover:text-primary">
            Buat akun
          </Link>
        </p>
      </form>
    </AuthShell>
  )
}
