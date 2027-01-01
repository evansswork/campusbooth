import Link from 'next/link'
import { useRouter } from 'next/router'
import { useState } from 'react'
import { AuthShell } from '@/components/Layout'
import { Alert, Button, Field, Icon, Input } from '@/components/ui'
import { createClient } from '@/lib/supabase/component'
import { PESAN_ERROR_MASUK } from '@/lib/label'
import { tujuanAman } from '@/lib/tujuan'

export async function getServerSideProps(context) {
  return {
    props: {
      kodeErrorAwal: typeof context.query.error === 'string' ? context.query.error : '',
      nextAwal: typeof context.query.next === 'string' ? context.query.next : '',
      daftarAwal: Boolean(context.query.daftar),
      alasanAwal: typeof context.query.alasan === 'string' ? context.query.alasan : '',
    },
  }
}

export default function Masuk({ kodeErrorAwal = '', nextAwal = '', daftarAwal = false, alasanAwal = '' }) {
  const router = useRouter()
  const kodeError = (typeof router.query.error === 'string' ? router.query.error : '') || kodeErrorAwal
  const next = (typeof router.query.next === 'string' ? router.query.next : '') || nextAwal
  const daftar = Boolean(router.query.daftar) || daftarAwal
  const alasan = (typeof router.query.alasan === 'string' ? router.query.alasan : '') || alasanAwal
  const sesiHabis = alasan === 'sesi-habis'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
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

    // Sesuai alur peran:
    // 1. Jika ada query next yang aman -> kembali ke halaman asal.
    // 2. Superadmin -> /superadmin/akun
    // 3. Ketua (can_chair) atau anggota panitia (event_members) -> /ketua
    // 4. Tenant / publik -> / (Beranda)
    const nextAman = tujuanAman(next)
    if (nextAman) {
      router.replace(nextAman)
      return
    }
    const appMeta = data?.user?.app_metadata || {}
    if (appMeta.role === 'superadmin') {
      router.replace('/superadmin/akun')
      return
    }
    if (appMeta.can_chair === true) {
      router.replace('/ketua')
      return
    }
    const uid = data?.user?.id
    if (uid) {
      const { data: mem } = await supabase
        .from('event_members')
        .select('event_id')
        .eq('user_id', uid)
        .limit(1)
      if (mem && mem.length > 0) {
        router.replace('/ketua')
        return
      }
    }
    router.replace('/')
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
        {sesiHabis && (
          <Alert warna="warn" judul="Sesi berakhir">
            Sesi login kamu sudah berakhir. Silakan masuk ulang untuk melanjutkan.
          </Alert>
        )}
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

        <div className="flex justify-end pt-0.5 text-sm">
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
