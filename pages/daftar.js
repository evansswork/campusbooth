import Link from 'next/link'
import { useRouter } from 'next/router'
import { useState } from 'react'
import { AuthShell } from '@/components/Layout'
import { Alert, Button, Field, Input } from '@/components/ui'
import { createClient } from '@/lib/supabase/component'

function hitungKekuatanSandi(pw) {
  if (!pw) return { skor: 0, label: 'Minimal 8 karakter.', warna: 'text-muted' }
  let s = 0
  if (pw.length >= 8) s++
  if (/[0-9]/.test(pw)) s++
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) s++
  if (pw.length < 8) return { skor: 1, label: 'Kata sandi belum mencapai 8 karakter.', warna: 'text-danger-ink' }
  if (s <= 2) return { skor: 2, label: 'Kata sandi cukup: minimal 8 karakter.', warna: 'text-primary' }
  if (s === 3) return { skor: 3, label: 'Kata sandi kuat: minimal 8 karakter, ada angka.', warna: 'text-tersedia-ink' }
  return { skor: 4, label: 'Kata sandi sangat kuat.', warna: 'text-tersedia-ink' }
}

export default function Daftar() {
  const router = useRouter()
  const { next } = router.query
  const [f, setF] = useState({ nama: '', usaha: '', email: '', wa: '', password: '' })
  const [setuju, setSetuju] = useState(false)
  const [galat, setGalat] = useState('')
  const [loading, setLoading] = useState(false)
  const ubah = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const kekuatan = hitungKekuatanSandi(f.password)
  const nextStr = typeof next === 'string' ? next : ''
  const qsNext = nextStr ? `?next=${encodeURIComponent(nextStr)}` : ''

  async function kirim(e) {
    e.preventDefault()
    setGalat('')
    if (!f.nama.trim()) return setGalat('Nama lengkap wajib diisi.')
    if (f.password.length < 8) return setGalat('Kata sandi minimal 8 karakter.')
    const waBersih = f.wa.replace(/[\s-]/g, '')
    if (waBersih && !/^0\d{8,14}$/.test(waBersih)) {
      return setGalat('Nomor WhatsApp harus diawali 0, contoh 081234567890.')
    }
    if (!setuju) return setGalat('Centang persetujuan ketentuan sewa booth terlebih dahulu.')

    // Simpan nama usaha default ke localStorage agar otomatis terisi saat membuka form pengajuan
    if (typeof window !== 'undefined' && f.usaha.trim()) {
      try { window.localStorage.setItem('cb_default_usaha', f.usaha.trim()) } catch {}
    }

    setLoading(true)
    const { error } = await createClient().auth.signUp({
      email: f.email.trim(),
      password: f.password,
      options: {
        data: {
          full_name: f.nama.trim(),
          phone_wa: waBersih || null,
        },
      },
    })
    setLoading(false)
    if (error) {
      return setGalat(
        error.code === 'user_already_exists' ? 'Email sudah terdaftar. Silakan masuk.' : error.message
      )
    }
    router.push(`/masuk?daftar=1${nextStr ? `&next=${encodeURIComponent(nextStr)}` : ''}`)
  }

  return (
    <AuthShell
      title="Buat akun"
      subtitle="Satu akun untuk semua peran. Kamu bisa langsung mengajukan booth. Kalau Ketua mengundangmu jadi panitia, izinnya muncul di akun yang sama."
      variant="register"
      nextQuery={nextStr}
    >
      <form onSubmit={kirim} className="space-y-4">
        {galat && <Alert warna="bad">{galat}</Alert>}

        <Field label="Nama lengkap">
          <Input
            required
            placeholder="Rina Saputri"
            value={f.nama}
            onChange={ubah('nama')}
            autoComplete="name"
          />
        </Field>

        <Field label="Nama usaha (opsional)">
          <Input
            placeholder="Es Kopi Rindu"
            value={f.usaha}
            onChange={ubah('usaha')}
          />
        </Field>

        <Field label="Email">
          <Input
            type="email"
            required
            placeholder="rina.saputri@gmail.com"
            value={f.email}
            onChange={ubah('email')}
            autoComplete="email"
          />
        </Field>

        <Field label="Nomor WhatsApp">
          <Input
            type="tel"
            placeholder="0812 3456 7788"
            value={f.wa}
            onChange={ubah('wa')}
            autoComplete="tel"
          />
        </Field>

        <div className="space-y-2">
          <Field label="Kata sandi">
            <Input
              type="password"
              required
              placeholder="••••••••••"
              value={f.password}
              onChange={ubah('password')}
              autoComplete="new-password"
            />
          </Field>
          {/* 4-segment strength bar (D13) */}
          <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
            {[1, 2, 3, 4].map((n) => (
              <span
                key={n}
                className={`h-1 rounded-full transition ${
                  n <= kekuatan.skor
                    ? kekuatan.skor === 1
                      ? 'bg-danger'
                      : kekuatan.skor === 2
                        ? 'bg-primary'
                        : 'bg-tersedia'
                    : 'bg-line'
                }`}
              />
            ))}
          </div>
          <p className={`text-xs ${kekuatan.warna}`}>{kekuatan.label}</p>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-sm text-ink-2 select-none">
          <input
            type="checkbox"
            checked={setuju}
            onChange={(e) => setSetuju(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-line bg-surface accent-primary"
          />
          <span>Saya setuju dengan ketentuan sewa booth CampusBooth</span>
        </label>

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Buat akun
        </Button>

        <p className="pt-1 text-center text-sm text-muted">
          Sudah punya akun?{' '}
          <Link href={`/masuk${qsNext}`} className="font-semibold text-ink hover:text-primary">
            Masuk
          </Link>
        </p>
      </form>
    </AuthShell>
  )
}
