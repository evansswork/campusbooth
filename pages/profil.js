import Link from 'next/link'
import { useState } from 'react'
import Layout from '@/components/Layout'
import { Alert, Badge, Button, Card, Eyebrow, Field, Icon, Input } from '@/components/ui'
import { createClient } from '@/lib/supabase/component'
import { dataWajib } from '@/lib/supabase/hasil'
import { requireUser } from '@/lib/supabase/require-user'
import { inisialNama } from '@/lib/label'

export async function getServerSideProps(context) {
  const auth = await requireUser(context)
  if (auth.redirect) return auth

  const uid = auth.claims.sub
  const [profRes, memRes] = await Promise.all([
    auth.supabase.from('profiles').select('id, full_name, phone_wa, created_at').eq('id', uid).maybeSingle(),
    auth.supabase
      .from('event_members')
      .select('event_id, role, can_edit_map, can_verify_payment, events(name, slug, status)')
      .eq('user_id', uid),
  ])

  return {
    props: {
      profil: dataWajib(profRes, 'profil') ?? { id: uid, full_name: '', phone_wa: '' },
      email: auth.claims.email ?? '',
      isSuperadmin: auth.claims.app_metadata?.role === 'superadmin',
      canChair: Boolean(auth.claims.app_metadata?.can_chair),
      memberships: dataWajib(memRes, 'peran panitia') ?? [],
    },
  }
}

export default function Profil({ profil, email, isSuperadmin, canChair, memberships }) {
  const [nama, setNama] = useState(profil?.full_name ?? '')
  const [wa, setWa] = useState(profil?.phone_wa ?? '')
  const [pesan, setPesan] = useState(null)
  const [loading, setLoading] = useState(false)

  async function simpan(e) {
    e.preventDefault()
    setPesan(null)
    if (!nama.trim()) return setPesan({ warna: 'bad', teks: 'Nama lengkap wajib diisi.' })
    const waBersih = wa.replace(/[\s-]/g, '')
    if (waBersih && !/^0\d{8,14}$/.test(waBersih)) {
      return setPesan({ warna: 'bad', teks: 'Nomor WhatsApp harus diawali 0, contoh 081234567890.' })
    }
    setLoading(true)
    const { error } = await createClient()
      .from('profiles')
      .update({ full_name: nama.trim(), phone_wa: waBersih || null })
      .eq('id', profil.id)
    setLoading(false)
    setPesan(
      error
        ? { warna: 'bad', teks: error.message }
        : { warna: 'ok', teks: 'Perubahan profil berhasil disimpan.' }
    )
  }

  return (
    <Layout title="Pengaturan akun" lebar="max-w-3xl">
      <Link
        href="/pengajuan"
        className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2 hover:text-primary sm:text-sm"
      >
        <Icon name="back" size={15} />
        <span>Kembali ke Pengajuan Saya</span>
      </Link>

      <div className="mt-4">
        <Eyebrow>Akun & Peran</Eyebrow>
        <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
          Pengaturan akun
        </h1>
        <p className="mt-1.5 text-sm text-ink-2">
          Satu akun dipakai untuk mengajukan booth sebagai tenant maupun bertugas sebagai panitia acara.
        </p>
      </div>

      <div className="mt-7 grid gap-6 md:grid-cols-12">
        <Card className="p-6 sm:p-7 md:col-span-7">
          <div className="flex items-center gap-3.5 border-b border-line pb-5">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary font-display text-base font-extrabold text-[#131312]">
              {inisialNama(nama, email)}
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-bold text-ink">{nama || 'Pengguna CampusBooth'}</p>
              <p className="truncate text-xs text-muted">{email}</p>
            </div>
          </div>

          <form onSubmit={simpan} className="mt-5 space-y-4">
            {pesan && <Alert warna={pesan.warna}>{pesan.teks}</Alert>}

            <Field label="Email" hint="Email akun tidak dapat diubah.">
              <Input value={email} disabled />
            </Field>

            <Field label="Nama lengkap">
              <Input
                required
                placeholder="Nama lengkap"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
              />
            </Field>

            <Field
              label="Nomor WhatsApp"
              hint="Dipakai panitia untuk menghubungimu terkait pengajuan booth."
            >
              <Input
                type="tel"
                placeholder="081234567890"
                value={wa}
                onChange={(e) => setWa(e.target.value)}
              />
            </Field>

            <Button type="submit" className="w-full" loading={loading}>
              Simpan perubahan
            </Button>
          </form>

          <p className="mt-5 border-t border-line pt-4 text-center text-xs text-ink-2">
            Ingin mengganti kata sandi?{' '}
            <Link href="/lupa-sandi" className="font-semibold text-primary hover:underline">
              Kirim tautan atur ulang sandi
            </Link>
          </p>
        </Card>

        {/* Peran Aktif (D25) */}
        <div className="space-y-4 md:col-span-5">
          <Card>
            <h2 className="font-display text-base font-bold text-ink">Peran aktifmu</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Peran melekat per acara, bukan per akun.
            </p>

            <ul className="mt-4 space-y-2.5 text-xs">
              <li className="flex items-center justify-between rounded-xl border border-line bg-[#151412] px-3.5 py-2.5">
                <span className="flex items-center gap-2 font-medium text-ink">
                  <Icon name="file" size={15} className="text-tersedia" />
                  <span>Tenant pengaju booth</span>
                </span>
                <Badge warna="tersedia" dot={false}>Tenant</Badge>
              </li>

              {isSuperadmin && (
                <li className="flex items-center justify-between rounded-xl border border-line bg-[#151412] px-3.5 py-2.5">
                  <span className="flex items-center gap-2 font-medium text-ink">
                    <Icon name="shield" size={15} className="text-primary" />
                    <span>Superadmin CampusBooth</span>
                  </span>
                  <Badge warna="gold" dot={false}>Superadmin</Badge>
                </li>
              )}

              {canChair && (
                <li className="flex items-center justify-between rounded-xl border border-line bg-[#151412] px-3.5 py-2.5">
                  <span className="flex items-center gap-2 font-medium text-ink">
                    <Icon name="grid" size={15} className="text-primary" />
                    <span>Akses pembuat acara</span>
                  </span>
                  <Badge warna="gold" dot={false}>Ketua</Badge>
                </li>
              )}

              {memberships.map((m) => {
                const ev = Array.isArray(m.events) ? m.events[0] : m.events
                if (!ev) return null
                const izin =
                  m.role === 'ketua'
                    ? 'Ketua Acara'
                    : [m.can_edit_map && 'Edit denah', m.can_verify_payment && 'Verifikasi bayar']
                        .filter(Boolean)
                        .join(' · ') || 'Panitia'
                return (
                  <li
                    key={`${m.event_id}-${m.role}`}
                    className="rounded-xl border border-line bg-[#151412] px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-ink">{ev.name}</span>
                      <Badge warna="gold" dot={false}>
                        {m.role === 'ketua' ? 'Ketua' : 'Panitia'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">{izin}</p>
                  </li>
                )
              })}
            </ul>
          </Card>
        </div>
      </div>
    </Layout>
  )
}
