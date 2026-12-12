// Kustomisasi tampilan booth terkonfirmasi sampai H-1 pukul 23.59 WIB (Figma D07 & M12).
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useRef, useState } from 'react'
import Layout from '@/components/Layout'
import { Alert, Badge, Button, Card, Eyebrow, Field, Icon, Input } from '@/components/ui'
import { createClient } from '@/lib/supabase/component'
import { requireUser } from '@/lib/supabase/require-user'
import { BUCKET, PATH, cekFile, linkPublik } from '@/lib/storage'
import { tanggalPendek, ukuranFile } from '@/lib/format'
import { inisialNama } from '@/lib/label'

const TEMPLATE = [
  { id: 'tenda', label: 'Tenda', icon: 'tent' },
  { id: 'meja', label: 'Meja + kanopi', icon: 'grid' },
  { id: 'gerobak', label: 'Gerobak', icon: 'box' },
]

// 8 warna utama sesuai D07 + kompatibel dengan nilai warna seed (#C9A97A, #8B3A3A, dll)
const PALET = [
  '#8F6D3F', // Cokelat kopi / kayu (utama di D07)
  '#D94B4B', // Merah bata
  '#E86A28', // Oranye senja
  '#DF9F1F', // Kuning kunyit
  '#2F945A', // Hijau daun
  '#238380', // Toska gelap
  '#3366CC', // Biru kobalt
  '#8656C8', // Ungu anggur
  '#C9A97A', // Champagne emas
  '#8B3A3A', // Marun
]

export async function getServerSideProps(context) {
  const auth = await requireUser(context)
  if (auth.redirect) return auth

  const { data: app } = await auth.supabase
    .from('applications')
    .select('id, event_id, status, business_name, events(name, slug, start_date, status), booths(code), booth_designs(*)')
    .eq('id', context.params.id)
    .maybeSingle()

  if (!app) return { notFound: true }
  return { props: { app, serverNow: Date.now() } }
}

function PratinjauBooth({ template, color, logo, teks, kodeBooth, mode = '3d', inisial }) {
  const warnaUtama = color && color !== 'default' ? color : PALET[0]

  if (mode === 'atas') {
    return (
      <div className="grid place-items-center rounded-2xl bg-gradient-to-b from-[#EAF2FA] to-[#F7F4EE] p-8">
        <svg viewBox="0 0 360 280" className="w-full max-w-md">
          <ellipse cx="180" cy="145" rx="145" ry="105" fill="#DDD6C7" />
          <rect x="85" y="55" width="190" height="170" rx="12" fill={warnaUtama} />
          {template === 'tenda' && (
            <>
              <line x1="85" y1="55" x2="180" y2="140" stroke="#FFF" strokeOpacity="0.35" strokeWidth="2" />
              <line x1="275" y1="55" x2="180" y2="140" stroke="#FFF" strokeOpacity="0.35" strokeWidth="2" />
              <line x1="85" y1="225" x2="180" y2="140" stroke="#000" strokeOpacity="0.2" strokeWidth="2" />
              <line x1="275" y1="225" x2="180" y2="140" stroke="#000" strokeOpacity="0.2" strokeWidth="2" />
            </>
          )}
          <rect x="115" y="122" width="130" height="36" rx="8" fill="#1F1A14" fillOpacity="0.82" />
          <text x="180" y="145" textAnchor="middle" fontSize="13" fontWeight="700" fill="#F2EEE7">
            {(teks || 'Nama Usaha').slice(0, 22)}
          </text>
          <rect x="160" y="16" width="40" height="22" rx="11" fill="#1F1A14" />
          <text x="180" y="31" textAnchor="middle" fontSize="11" fontWeight="700" fill="#F2EEE7">
            {kodeBooth}
          </text>
        </svg>
      </div>
    )
  }

  if (mode === '3d') {
    return (
      <div className="grid place-items-center rounded-2xl bg-gradient-to-b from-[#1F1D1A] to-[#151412] p-8 border border-line">
        <svg viewBox="0 0 380 290" className="w-full max-w-md">
          {/* Bayangan lantai */}
          <ellipse cx="190" cy="242" rx="125" ry="22" fill="#0A0A09" opacity="0.7" />

          {/* Badge kode */}
          <rect x="170" y="14" width="40" height="22" rx="11" fill="#E5D5BC" />
          <text x="190" y="29" textAnchor="middle" fontSize="11" fontWeight="800" fill="#131312">
            {kodeBooth}
          </text>

          {/* Dinding kiri isometrik */}
          <polygon points="90,115 190,162 190,236 90,189" fill="#EAE3D6" />
          <polygon points="108,142 174,173 174,196 108,165" fill="#1A1816" />

          {/* Dinding kanan isometrik */}
          <polygon points="290,115 190,162 190,236 290,189" fill="#D5CCB8" />
          <polygon points="206,173 272,142 272,165 206,196" fill="#23201D" />

          {/* Pita kanopi */}
          <polygon points="84,104 190,154 190,166 84,116" fill={warnaUtama} opacity="0.85" />
          <polygon points="296,104 190,154 190,166 296,116" fill={warnaUtama} opacity="0.68" />

          {/* Atap sesuai template */}
          {template === 'tenda' && (
            <>
              <polygon points="84,104 190,46 190,154" fill={warnaUtama} />
              <polygon points="296,104 190,46 190,154" fill={warnaUtama} opacity="0.82" />
            </>
          )}
          {template === 'meja' && (
            <polygon points="190,62 296,104 190,150 84,104" fill={warnaUtama} />
          )}
          {template === 'gerobak' && (
            <>
              <polygon points="190,68 288,106 190,148 92,106" fill={warnaUtama} />
              <circle cx="132" cy="218" r="15" fill="#131312" stroke="#E5D5BC" strokeWidth="2.5" />
              <circle cx="248" cy="218" r="15" fill="#131312" stroke="#E5D5BC" strokeWidth="2.5" />
            </>
          )}

          {/* Teks papan nama di depan */}
          <text
            x="140"
            y="235"
            textAnchor="middle"
            fontSize="12"
            fontWeight="800"
            fill="#E5D5BC"
            transform="rotate(24 140 235)"
          >
            {(teks || 'NAMA USAHA').toUpperCase()}
          </text>
        </svg>
      </div>
    )
  }

  // Tampak Depan (default seperti D07 desktop)
  return (
    <div className="grid place-items-center rounded-2xl bg-gradient-to-b from-[#EAF2FA] via-[#F2F4F5] to-[#F7F5EF] p-6 sm:p-10">
      <svg viewBox="0 0 420 310" className="w-full max-w-lg">
        {/* Badge Kode Booth */}
        <rect x="188" y="14" width="44" height="24" rx="12" fill="#1A1816" />
        <text x="210" y="30" textAnchor="middle" fontSize="11.5" fontWeight="800" fill="#F2EEE7">
          {kodeBooth}
        </text>

        {/* Bayangan alas */}
        <ellipse cx="210" cy="268" rx="155" ry="24" fill="#D8D2C5" />

        {/* Atap sesuai template */}
        {template === 'tenda' && (
          <>
            <polygon points="92,110 210,46 328,110" fill={warnaUtama} />
            <rect x="102" y="116" width="216" height="14" fill={warnaUtama} opacity="0.88" />
          </>
        )}
        {template === 'meja' && (
          <>
            <rect x="96" y="88" width="228" height="22" rx="6" fill={warnaUtama} />
            <rect x="104" y="114" width="212" height="10" fill={warnaUtama} opacity="0.72" />
          </>
        )}
        {template === 'gerobak' && (
          <>
            <rect x="104" y="84" width="212" height="26" rx="13" fill={warnaUtama} />
            <rect x="112" y="114" width="196" height="10" rx="5" fill={warnaUtama} opacity="0.78" />
          </>
        )}

        {/* Tiang & Latar Dalam Booth */}
        <rect x="112" y="130" width="196" height="86" fill="#E8D7C3" />
        <rect x="108" y="128" width="7" height="136" fill="#D5D2CC" />
        <rect x="305" y="128" width="7" height="136" fill="#D5D2CC" />

        {/* Papan Nama Usaha */}
        <rect x="128" y="136" width="164" height="34" rx="6" fill={warnaUtama} />
        <text x="210" y="158" textAnchor="middle" fontSize="14" fontWeight="700" fill="#FFFFFF">
          {teks || 'Nama Usaha'}
        </text>

        {/* Dekorasi cup/produk di meja */}
        <rect x="142" y="196" width="12" height="20" rx="2" fill="#23201D" />
        <rect x="174" y="198" width="11" height="18" rx="2" fill="#F5EFE6" />
        <rect x="250" y="196" width="12" height="20" rx="2" fill="#23201D" />

        {/* Lingkaran Logo Usaha di tengah */}
        <circle cx="210" cy="196" r="22" fill="#23201D" stroke={warnaUtama} strokeWidth="3.5" />
        {logo ? (
          <clipPath id="cb-logo-clip">
            <circle cx="210" cy="196" r="19" />
          </clipPath>
        ) : null}
        {logo ? (
          <image
            href={logo}
            x="191"
            y="177"
            width="38"
            height="38"
            preserveAspectRatio="xMidYMid slice"
            clipPath="url(#cb-logo-clip)"
          />
        ) : (
          <text x="210" y="200" textAnchor="middle" fontSize="11" fontWeight="800" fill={warnaUtama}>
            {inisial}
          </text>
        )}

        {/* Meja Counter Bawah */}
        <rect x="112" y="214" width="196" height="9" fill={warnaUtama} />
        <rect x="115" y="223" width="190" height="42" fill="#FAF8F4" stroke="#E2DDD2" strokeWidth="1" />

        {template === 'gerobak' && (
          <>
            <circle cx="145" cy="266" r="14" fill="#1F1A14" stroke="#FAF8F4" strokeWidth="3" />
            <circle cx="275" cy="266" r="14" fill="#1F1A14" stroke="#FAF8F4" strokeWidth="3" />
          </>
        )}
      </svg>
    </div>
  )
}

export default function AturBooth({ app, serverNow }) {
  const router = useRouter()
  const supabase = createClient()
  const ev = Array.isArray(app.events) ? app.events[0] : app.events
  const booth = Array.isArray(app.booths) ? app.booths[0] : app.booths
  const awal = (Array.isArray(app.booth_designs) ? app.booth_designs[0] : app.booth_designs) || {}

  const warnaAwal = awal.color && awal.color !== 'default' ? awal.color : PALET[0]
  const [template, setTemplate] = useState(awal.template || 'tenda')
  const [color, setColor] = useState(warnaAwal)
  const [teks, setTeks] = useState(awal.sign_text ?? app.business_name.slice(0, 30))
  const [file, setFile] = useState(null)
  const [logoPathAktif, setLogoPathAktif] = useState(awal.reset_at ? null : awal.logo_path || null)
  const [pratinjauLogo, setPratinjauLogo] = useState(
    !awal.reset_at && awal.logo_path ? linkPublik(supabase, BUCKET.BOOTH_ASSETS, awal.logo_path) : null
  )
  const [modePratinjau, setModePratinjau] = useState('depan') // '3d' | 'depan' | 'atas'
  const [galat, setGalat] = useState('')
  const [ok, setOk] = useState(false)
  const [loading, setLoading] = useState(false)
  const inputRef = useRef(null)

  const h1 = new Date(new Date(`${ev.start_date}T23:59:59+07:00`).getTime() - 86_400_000)
  const tutup = (serverNow ?? 0) > h1.getTime() || ev.status !== 'published'
  const bolehSimpan = !tutup && app.status === 'confirmed'

  const paletTampil = PALET.some((p) => p.toLowerCase() === color.toLowerCase())
    ? PALET
    : [color, ...PALET]

  function pilihFile(e) {
    const f = e.target.files?.[0] ?? null
    if (!f) return
    const salah = cekFile(BUCKET.BOOTH_ASSETS, f)
    if (salah) {
      setGalat(salah)
      return
    }
    setGalat('')
    setFile(f)
    setPratinjauLogo(URL.createObjectURL(f))
  }

  function aturUlangForm() {
    setTemplate('tenda')
    setColor(PALET[0])
    setTeks(app.business_name.slice(0, 30))
    setFile(null)
    setLogoPathAktif(null)
    setPratinjauLogo(null)
    setGalat('')
    setOk(false)
  }

  async function simpan(e) {
    e.preventDefault()
    if (!bolehSimpan) return
    setGalat('')
    setOk(false)
    setLoading(true)

    let logoPath = logoPathAktif
    if (file) {
      logoPath = PATH.logoBooth(app.event_id, app.id, file)
      const up = await supabase.storage.from(BUCKET.BOOTH_ASSETS).upload(logoPath, file)
      if (up.error) {
        setLoading(false)
        setGalat(`Gagal mengunggah logo: ${up.error.message}`)
        return
      }
    }

    const { error } = await supabase.rpc('save_booth_design', {
      p_application_id: app.id,
      p_template: template,
      p_color: color,
      p_logo_path: logoPath,
      p_sign_text: teks.trim() || null,
    })
    setLoading(false)
    if (error) {
      setGalat(error.message)
      return
    }
    setLogoPathAktif(logoPath)
    setFile(null)
    setOk(true)
    router.replace(router.asPath, undefined, { scroll: false })
  }

  const namaLogo = file
    ? file.name
    : logoPathAktif
      ? logoPathAktif.split('/').pop()
      : 'Belum ada logo dipilih'

  const ketLogo = file
    ? `${ukuranFile(file.size)} · PNG/JPG maks. 1 MB`
    : 'PNG/JPG maks. 1 MB'

  return (
    <Layout title={`Atur tampilan booth ${booth?.code || ''}`}>
      <Link
        href="/pengajuan"
        className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2 hover:text-primary sm:text-sm"
      >
        <Icon name="back" size={15} />
        <span>Pengajuan Saya</span>
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Eyebrow>Kustomisasi Booth</Eyebrow>
          <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
            Atur tampilan booth {booth?.code}
          </h1>
          <p className="mt-1 text-sm text-ink-2">
            {app.business_name} · {ev.name}
          </p>
        </div>

        <Badge warna={tutup ? 'info' : 'dipesan'} dot={false} className="px-3.5 py-1.5">
          <Icon name="clock" size={13} />
          <span>
            {tutup
              ? `Tampilan dikunci sejak ${tanggalPendek(h1)}, 23.59 WIB`
              : `Bisa diubah sampai ${tanggalPendek(h1)}, 23.59`}
          </span>
        </Badge>
      </div>

      {/* Callout kondisi (G01: lewat H-1 / direset Ketua / belum confirmed) */}
      <div className="mt-5 space-y-3">
        {app.status !== 'confirmed' && (
          <Alert warna="bad" judul="Kustomisasi belum terbuka">
            Kustomisasi tampilan booth hanya tersedia untuk reservasi yang sudah Terkonfirmasi.
          </Alert>
        )}
        {tutup && app.status === 'confirmed' && (
          <Alert warna="info" judul="Tampilan booth sudah dikunci">
            Batas ubah {tanggalPendek(h1)}, 23.59 WIB sudah lewat. Tampilan ini yang muncul di denah 3D publik.
          </Alert>
        )}
        {awal.reset_at && (
          <Alert warna="bad" judul="Tampilan booth-mu direset Ketua">
            Alasan: {awal.reset_reason}.{' '}
            {!tutup ? `Kamu masih bisa mengubahnya kembali sampai ${tanggalPendek(h1)}.` : ''}
          </Alert>
        )}
      </div>

      {/* Grid Utama (D07): Form Kontrol (Kiri 4 kolom) + Pratinjau Langsung (Kanan 8 kolom) */}
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-12">
        {/* Kontrol Kustomisasi */}
        <div className="space-y-4 lg:col-span-4">
          <Card>
            <form onSubmit={simpan} className="space-y-5">
              {galat && <Alert warna="bad">{galat}</Alert>}
              {ok && <Alert warna="ok">Tampilan booth berhasil disimpan dan tampil di denah 3D publik.</Alert>}

              {/* Template 3 kartu dengan ikon (D07) */}
              <div>
                <p className="mb-2.5 text-sm font-semibold text-ink">Template</p>
                <div className="grid grid-cols-3 gap-2.5">
                  {TEMPLATE.map((t) => {
                    const aktif = template === t.id
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={!bolehSimpan}
                        onClick={() => setTemplate(t.id)}
                        className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3.5 text-center text-xs transition ${
                          aktif
                            ? 'border-primary bg-primary-soft font-bold text-ink'
                            : 'border-line bg-[#151412] font-medium text-ink-2 hover:border-primary/40 hover:text-ink'
                        } disabled:opacity-60`}
                      >
                        <Icon name={t.icon} size={18} className={aktif ? 'text-primary' : 'text-ink-2'} />
                        <span>{t.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Warna Utama Swatches (D07) */}
              <div>
                <p className="mb-2.5 text-sm font-semibold text-ink">Warna utama</p>
                <div className="flex flex-wrap gap-2.5">
                  {paletTampil.map((c) => {
                    const aktif = color.toLowerCase() === c.toLowerCase()
                    return (
                      <button
                        key={c}
                        type="button"
                        disabled={!bolehSimpan}
                        onClick={() => setColor(c)}
                        aria-label={`Pilih warna ${c}`}
                        aria-pressed={aktif}
                        style={{ backgroundColor: c }}
                        className={`h-9 w-9 rounded-full transition ${
                          aktif
                            ? 'scale-110 ring-2 ring-ink ring-offset-2 ring-offset-surface'
                            : 'opacity-85 hover:opacity-100'
                        } disabled:cursor-not-allowed`}
                      />
                    )
                  })}
                </div>
              </div>

              {/* Logo Upload Row (D07) */}
              <div>
                <p className="mb-2 text-sm font-semibold text-ink">Logo</p>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-[#151412] px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2 text-ink-2">
                      {pratinjauLogo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={pratinjauLogo} alt="Logo" className="h-full w-full object-cover" />
                      ) : (
                        <Icon name="image" size={17} />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-ink">{namaLogo}</p>
                      <p className="text-[11px] text-muted">{ketLogo}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!bolehSimpan}
                    onClick={() => inputRef.current?.click()}
                    className="shrink-0 text-xs font-semibold text-ink hover:text-primary disabled:opacity-50"
                  >
                    {pratinjauLogo ? 'Ganti' : 'Pilih'}
                  </button>
                  <input
                    ref={inputRef}
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={pilihFile}
                  />
                </div>
              </div>

              {/* Teks Papan Nama */}
              <Field label="Teks papan nama" hint={`${teks.length}/30 karakter`}>
                <Input
                  maxLength={30}
                  disabled={!bolehSimpan}
                  placeholder="Es Kopi Rindu"
                  value={teks}
                  onChange={(e) => setTeks(e.target.value)}
                />
              </Field>

              {/* Tombol Simpan + Atur Ulang */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button type="submit" loading={loading} disabled={!bolehSimpan}>
                  Simpan tampilan
                </Button>
                {bolehSimpan && (
                  <Button type="button" varian="ghost" onClick={aturUlangForm}>
                    Atur ulang
                  </Button>
                )}
              </div>
            </form>
          </Card>

          <Alert warna="info" icon="alert">
            Posisi dan ukuran booth tidak bisa diubah karena denah sudah terkunci. Ketua dapat mengembalikan desain ke bawaan jika isinya tidak pantas.
          </Alert>
        </div>

        {/* Pratinjau Langsung (D07) */}
        <Card className="p-5 sm:p-6 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-ink">Pratinjau langsung</h2>
            <div className="inline-flex rounded-xl border border-line bg-[#141312] p-1">
              {[
                { id: '3d', label: '3D' },
                { id: 'depan', label: 'Depan' },
                { id: 'atas', label: 'Atas' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModePratinjau(m.id)}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    modePratinjau === m.id
                      ? 'bg-surface-2 text-ink'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <PratinjauBooth
            template={template}
            color={color}
            logo={pratinjauLogo}
            teks={teks}
            kodeBooth={booth?.code || 'A1'}
            mode={modePratinjau}
            inisial={inisialNama(teks || app.business_name)}
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>Tampilan ini muncul otomatis di denah 3D publik untuk pengunjung.</span>
            {ev?.slug && (
              <Link href={`/acara/${ev.slug}/3d`} className="font-semibold text-primary hover:underline">
                Lihat di denah 3D →
              </Link>
            )}
          </div>
        </Card>
      </div>
    </Layout>
  )
}
