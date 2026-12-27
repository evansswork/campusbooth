// Rute /pengajuan/[id]/feedback (sesuai Figma D08 · Feedback acara).
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useState } from 'react'
import Layout from '@/components/Layout'
import { rentangTanggal } from '@/components/KartuAcara'
import {
  Alert,
  BoothChip,
  Button,
  ButtonLink,
  Card,
  Eyebrow,
  Field,
  Icon,
  Textarea,
} from '@/components/ui'
import { satu, ukuranBoothDariEmbed } from '@/components/PengajuanBlok'
import { createClient } from '@/lib/supabase/component'
import { dataWajib } from '@/lib/supabase/hasil'
import { requireUser } from '@/lib/supabase/require-user'

const SKALA_KERAMAIAN = [
  { nilai: 1, label: 'Sepi' },
  { nilai: 2, label: 'Kurang' },
  { nilai: 3, label: 'Cukup' },
  { nilai: 4, label: 'Ramai' },
  { nilai: 5, label: 'Sangat ramai' },
]

export async function getServerSideProps(context) {
  const auth = await requireUser(context)
  if (auth.redirect) return auth

  const appRes = await auth.supabase
    .from('applications')
    .select(
      'id, event_id, status, business_name, events(name, slug, start_date, end_date, status, area_width_m, area_length_m), booths(code, w_pct, h_pct), event_feedback(*)'
    )
    .eq('id', context.params.id)
    .maybeSingle()
  const app = dataWajib(appRes, 'pengajuan')

  if (!app) return { notFound: true }
  return { props: { app } }
}

function BintangBaris({ label, nilai, onChange, disabled }) {
  return (
    <div className="space-y-2">
      <p className="font-display text-base font-bold text-ink">{label}</p>
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => {
            const aktif = n <= nilai
            return (
              <button
                key={n}
                type="button"
                disabled={disabled}
                onClick={() => onChange(n)}
                aria-label={`${n} dari 5 bintang`}
                className={`text-2xl leading-none transition hover:scale-110 disabled:cursor-default ${
                  aktif ? 'text-dipesan-ink' : 'text-line'
                }`}
              >
                ★
              </button>
            )
          })}
        </div>
        <span className="ml-1 text-sm font-medium text-ink-2">
          {nilai ? `${nilai}/5` : 'Pilih 1–5'}
        </span>
      </div>
    </div>
  )
}

export default function HalamanFeedback({ app }) {
  const router = useRouter()
  const ev = satu(app.events)
  const booth = satu(app.booths)
  const fbAda = satu(app.event_feedback)

  const [crowd, setCrowd] = useState(fbAda?.crowd_rating || 0)
  const [lokasi, setLokasi] = useState(fbAda?.location_rating || 0)
  const [kelola, setKelola] = useState(fbAda?.management_rating || 0)
  const [saran, setSaran] = useState(fbAda?.suggestion || '')
  const [galat, setGalat] = useState('')
  const [loading, setLoading] = useState(false)

  const memenuhiSyarat = app.status === 'confirmed' && ev?.status === 'finished' && !fbAda
  const ukuran = ukuranBoothDariEmbed(booth, ev)

  async function kirim(e) {
    e.preventDefault()
    setGalat('')
    if (!crowd || !lokasi || !kelola) {
      return setGalat('Beri nilai 1–5 untuk ketiga aspek penilaian terlebih dahulu.')
    }
    setLoading(true)
    const { error } = await createClient().rpc('submit_event_feedback', {
      p_application_id: app.id,
      p_crowd_rating: crowd,
      p_location_rating: lokasi,
      p_management_rating: kelola,
      p_suggestion: saran.trim() || null,
    })
    setLoading(false)
    if (error) return setGalat(error.message)
    router.push('/pengajuan?feedback=1')
  }

  return (
    <Layout title={`Feedback · ${ev?.name || 'Acara'}`}>
      <Link
        href="/pengajuan"
        className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2 hover:text-primary sm:text-sm"
      >
        <Icon name="back" size={15} />
        <span>Pengajuan Saya</span>
      </Link>

      <div className="mt-4">
        <Eyebrow>Setelah Acara</Eyebrow>
        <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
          Bagaimana {ev?.name}?
        </h1>
        <p className="mt-1.5 text-sm text-ink-2">
          Penilaianmu membantu panitia menata acara berikutnya. Satu feedback per booth.
        </p>
      </div>

      <div className="mt-7 grid items-start gap-6 lg:grid-cols-12">
        {/* Form Feedback Kiri (D08) */}
        <Card className="p-6 sm:p-8 lg:col-span-8">
          {fbAda ? (
            <div className="space-y-5">
              <Alert warna="ok" judul="Feedback untuk booth ini sudah dikirim">
                Terima kasih sudah membagikan penilaianmu untuk {ev?.name}.
              </Alert>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-line bg-[#151412] p-4">
                  <p className="text-xs text-muted">Keramaian sekitar booth</p>
                  <p className="mt-1 font-display text-xl font-extrabold text-primary">
                    {fbAda.crowd_rating} / 5
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-[#151412] p-4">
                  <p className="text-xs text-muted">Lokasi & fasilitas</p>
                  <p className="mt-1 font-display text-xl font-extrabold text-primary">
                    {fbAda.location_rating} / 5
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-[#151412] p-4">
                  <p className="text-xs text-muted">Pengelolaan acara</p>
                  <p className="mt-1 font-display text-xl font-extrabold text-primary">
                    {fbAda.management_rating} / 5
                  </p>
                </div>
              </div>
              {fbAda.suggestion && (
                <div className="rounded-xl border border-line bg-[#151412] p-4 text-sm text-ink-2">
                  <p className="text-xs font-semibold text-muted">Saranmu</p>
                  <p className="mt-1">{fbAda.suggestion}</p>
                </div>
              )}
              <ButtonLink href="/pengajuan" varian="secondary">
                Kembali ke Pengajuan Saya
              </ButtonLink>
            </div>
          ) : !memenuhiSyarat ? (
            <div className="space-y-4">
              <Alert warna="info" judul="Feedback belum dapat diisi">
                Form feedback hanya terbuka untuk reservasi Terkonfirmasi setelah acara ditandai Selesai oleh Ketua.
              </Alert>
              <ButtonLink href="/pengajuan" varian="secondary">
                Kembali ke Pengajuan Saya
              </ButtonLink>
            </div>
          ) : (
            <form onSubmit={kirim} className="space-y-7">
              {galat && <Alert warna="bad">{galat}</Alert>}

              {/* 1. Keramaian 1–5 Kartu (D08) */}
              <div className="space-y-3">
                <p className="font-display text-base font-bold text-ink">
                  Keramaian di sekitar booth
                </p>
                <div className="grid grid-cols-5 gap-2 sm:gap-3">
                  {SKALA_KERAMAIAN.map((s) => {
                    const aktif = crowd === s.nilai
                    return (
                      <button
                        key={s.nilai}
                        type="button"
                        onClick={() => setCrowd(s.nilai)}
                        className={`flex flex-col items-center justify-center rounded-2xl border py-3.5 px-2 text-center transition ${
                          aktif
                            ? 'border-primary bg-primary text-[#131312] shadow-md'
                            : 'border-line bg-[#151412] text-ink hover:border-primary/45'
                        }`}
                      >
                        <span className="font-display text-xl font-extrabold">{s.nilai}</span>
                        <span
                          className={`mt-1 text-[11px] font-medium ${
                            aktif ? 'text-[#131312]' : 'text-muted'
                          }`}
                        >
                          {s.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* 2. Lokasi & Fasilitas */}
              <BintangBaris
                label="Kesesuaian lokasi & fasilitas booth"
                nilai={lokasi}
                onChange={setLokasi}
              />

              {/* 3. Pengelolaan Acara */}
              <BintangBaris
                label="Kepuasan terhadap pengelolaan acara"
                nilai={kelola}
                onChange={setKelola}
              />

              {/* 4. Saran */}
              <Field label="Saran untuk panitia">
                <Textarea
                  rows={4}
                  maxLength={1000}
                  placeholder="Colokan listrik di baris B sering mati saat sore. Mohon tambah tempat sampah dekat area makan…"
                  value={saran}
                  onChange={(e) => setSaran(e.target.value)}
                />
              </Field>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button type="submit" size="lg" loading={loading}>
                  Kirim feedback
                </Button>
                <ButtonLink href="/pengajuan" varian="ghost" size="lg">
                  Nanti saja
                </ButtonLink>
              </div>
            </form>
          )}
        </Card>

        {/* Sidebar Kanan (D08) */}
        <div className="space-y-4 lg:col-span-4">
          <Card className="flex items-center gap-3.5">
            <BoothChip code={booth?.code || '—'} ukuran={ukuran} status="filled" />
            <div>
              <p className="font-display text-base font-bold text-ink">Booth {booth?.code}</p>
              <p className="mt-0.5 text-xs text-ink-2">
                {ev?.name} · {rentangTanggal(ev)}
              </p>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 font-display text-base font-bold text-ink">
              <Icon name="eye" size={17} className="text-muted" />
              <span>Siapa yang melihat?</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-2">
              Hanya Ketua Acara dan Superadmin. Ketua melihat ringkasan skor rata-rata seluruh booth untuk bahan evaluasi bazar berikutnya.
            </p>
          </Card>
        </div>
      </div>
    </Layout>
  )
}
