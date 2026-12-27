import Link from 'next/link'
import { useRouter } from 'next/router'
import { useRef, useState, useSyncExternalStore } from 'react'
import Layout from '@/components/Layout'
import { formatUkuranBooth, useBooths } from '@/components/Denah'
import { bolehDiajukan, slotDibukaLagi, statusPendaftaran } from '@/components/KartuAcara'
import {
  Alert,
  BoothChip,
  Button,
  ButtonLink,
  Card,
  Eyebrow,
  Field,
  Icon,
  Input,
  Select,
  Textarea,
} from '@/components/ui'
import { createClient } from '@/lib/supabase/component'
import { dataWajib } from '@/lib/supabase/hasil'
import { requireUser } from '@/lib/supabase/require-user'
import { BUCKET, PATH, cekFile } from '@/lib/storage'
import { rupiah, tanggalJam, ukuranFile } from '@/lib/format'
import { labelFasilitas } from '@/lib/label'
import { KETENTUAN } from '@/lib/ketentuan'

const subscribeNoop = () => () => {}
const bacaDefaultUsaha = () => {
  try {
    return window.localStorage.getItem('cb_default_usaha') || ''
  } catch {
    return ''
  }
}

const KATEGORI = ['Makanan', 'Minuman', 'Fashion', 'Kerajinan', 'Merchandise', 'Jasa', 'Lainnya']

export async function muatPropsAjukan(context, kodeDariPath = null) {
  const auth = await requireUser(context)
  if (auth.redirect) return auth
  const { supabase, claims } = auth

  const acaraRes = await supabase
    .from('events')
    .select('id, slug, name, location, status, registration_opens_at, registration_closes_at, map_image_path, map_width_px, map_height_px, area_width_m, area_length_m')
    .eq('slug', context.params.slug)
    .maybeSingle()
  const acara = dataWajib(acaraRes, 'acara')

  if (!acara || acara.status !== 'published') return { notFound: true }

  const [boothsRes, profRes, memRes, restRes] = await Promise.all([
    supabase.from('public_booth_status').select('*').eq('event_id', acara.id).order('code'),
    supabase.from('profiles').select('id, full_name, phone_wa').eq('id', claims.sub).maybeSingle(),
    supabase.from('event_members').select('role').eq('event_id', acara.id).eq('user_id', claims.sub).maybeSingle(),
    supabase.from('event_restrictions').select('reason').eq('event_id', acara.id).eq('tenant_id', claims.sub).maybeSingle(),
  ])

  const booths = dataWajib(boothsRes, 'status booth') ?? []
  const targetRef = kodeDariPath || context.query.booth || null
  const cocok =
    (targetRef &&
      booths.find(
        (b) => b.booth_id === targetRef || b.code.toLowerCase() === String(targetRef).toLowerCase()
      )) ||
    booths.find((b) => bolehDiajukan(acara, b)) ||
    booths.find((b) => b.status === 'available') ||
    booths[0] ||
    null

  return {
    props: {
      acara,
      boothAwal: booths,
      userId: claims.sub,
      boothAwalId: cocok?.booth_id ?? null,
      waAwal: dataWajib(profRes, 'profil')?.phone_wa ?? '',
      peranPanitia: dataWajib(memRes, 'peran panitia')?.role ?? null,
      alasanDibatasi: dataWajib(restRes, 'pembatasan tenant')?.reason ?? null,
    },
  }
}

export async function getServerSideProps(context) {
  return muatPropsAjukan(context, null)
}

export function FormAjukan({
  acara,
  boothAwal,
  userId,
  boothAwalId,
  waAwal,
  peranPanitia,
  alasanDibatasi,
}) {
  const router = useRouter()
  const [booths, , , , galatBooth] = useBooths(acara.id, boothAwal)
  const [boothId, setBoothId] = useState(boothAwalId)
  const [pilihBoothModal, setPilihBoothModal] = useState(false)

  const defaultUsaha = useSyncExternalStore(subscribeNoop, bacaDefaultUsaha, () => '')
  const [f, setF] = useState({ nama: null, kategori: 'Minuman', deskripsi: '', wa: waAwal || '' })
  const namaUsaha = f.nama ?? defaultUsaha
  const [file, setFile] = useState(null)
  const [seret, setSeret] = useState(false)
  const [setuju, setSetuju] = useState(false)

  // Field-level errors (D28 · Form pengajuan dengan error)
  const [errField, setErrField] = useState({})
  const [galatServer, setGalatServer] = useState('')
  const [loading, setLoading] = useState(false)
  const inputRef = useRef(null)

  const booth = booths.find((b) => b.booth_id === boothId) || null
  const daftar = statusPendaftaran(acara)
  const pendaftaranTutup = !daftar?.buka && !slotDibukaLagi(booth)
  const ubah = (k) => (e) => {
    const val = e.target.value
    setF((prev) => ({ ...prev, [k]: val }))
    if (errField[k]) setErrField((prev) => ({ ...prev, [k]: '' }))
  }

  function pilihProposal(berkas) {
    if (!berkas) return
    setFile(berkas)
    const salah = cekFile(BUCKET.PROPOSAL, berkas)
    setErrField((prev) => ({ ...prev, file: salah || '' }))
  }

  function validasi() {
    const e = {}
    if (!booth) e.booth = 'Pilih salah satu booth yang tersedia terlebih dahulu.'
    else if (booth.status !== 'available') e.booth = `Booth ${booth.code} baru saja diambil. Pilih booth lain.`
    else if (pendaftaranTutup) e.booth = `${daftar?.detail || 'Pendaftaran ditutup'}. Booth ${booth.code} tidak bisa diajukan.`
    if (!namaUsaha.trim()) e.nama = 'Isi nama usaha agar panitia bisa mengenali booth-mu.'
    if (!f.kategori) e.kategori = 'Pilih kategori produk.'
    if (!f.deskripsi.trim()) e.deskripsi = 'Deskripsi wajib diisi supaya Ketua bisa menilai produkmu.'
    const waBersih = f.wa.replace(/[\s-]/g, '')
    if (waBersih && !/^0\d{8,14}$/.test(waBersih)) {
      e.wa = 'Nomor WhatsApp harus diawali 0, contoh 081234567890.'
    }
    const salahFile = cekFile(BUCKET.PROPOSAL, file)
    if (salahFile) e.file = salahFile
    if (!setuju) e.setuju = 'Centang persetujuan ketentuan sewa sebelum mengirim pengajuan.'
    setErrField(e)
    return Object.keys(e).length === 0
  }

  async function kirim(ev) {
    ev.preventDefault()
    setGalatServer('')
    if (!validasi()) return

    setLoading(true)
    const supabase = createClient()

    // Simpan WA ke profil bila berubah
    const waBersih = f.wa.replace(/[\s-]/g, '')
    if (waBersih && waBersih !== waAwal) {
      const { error: errWa } = await supabase.from('profiles').update({ phone_wa: waBersih }).eq('id', userId)
      if (errWa) {
        setLoading(false)
        setGalatServer(`Nomor WhatsApp gagal disimpan: ${errWa.message}. Pengajuan belum terkirim, coba lagi.`)
        return
      }
    }

    const path = PATH.proposal(acara.id, userId)
    const up = await supabase.storage.from(BUCKET.PROPOSAL).upload(path, file)
    if (up.error) {
      setLoading(false)
      setGalatServer(`Unggahan gagal: ${up.error.message}. File belum terkirim, coba lagi.`)
      return
    }

    const { data, error } = await supabase.rpc('submit_application', {
      p_event_id: acara.id,
      p_booth_id: booth.booth_id,
      p_business_name: namaUsaha.trim(),
      p_category: f.kategori,
      p_description: f.deskripsi.trim(),
      p_proposal_path: path,
    })
    setLoading(false)

    if (error) {
      setGalatServer(error.message)
      return
    }

    const idBaru = data?.id || ''
    router.push(
      `/pengajuan/terkirim?id=${encodeURIComponent(idBaru)}&usaha=${encodeURIComponent(namaUsaha.trim())}&booth=${encodeURIComponent(booth.code)}&harga=${booth.price}&slug=${encodeURIComponent(acara.slug)}`
    )
  }

  const daftarGalat = Object.values(errField).filter(Boolean)
  const baris = String(booth?.code || '').replace(/[0-9]/g, '') || 'A'
  const ukuran = booth ? formatUkuranBooth(booth) : '—'

  return (
    <Layout title={`Ajukan sewa booth ${booth?.code || ''} · ${acara.name}`}>
      <Link
        href={`/acara/${acara.slug}`}
        className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2 hover:text-primary sm:text-sm"
      >
        <Icon name="back" size={15} />
        <span>Kembali ke denah</span>
      </Link>

      <div className="mt-4">
        <Eyebrow>Pengajuan Booth</Eyebrow>
        <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
          Ajukan sewa booth {booth?.code || ''}
        </h1>
        <p className="mt-1 text-sm text-ink-2">
          {acara.name} · {acara.location}
        </p>
      </div>

      {pendaftaranTutup && (
        <Alert warna="warn" judul={daftar?.detail || 'Pendaftaran ditutup'} className="mt-5">
          {daftar?.label === 'Segera'
            ? `Pengajuan bisa dikirim mulai ${tanggalJam(acara.registration_opens_at)}.`
            : `Pendaftaran berakhir ${tanggalJam(acara.registration_closes_at)}. Hanya booth yang dibuka lagi karena tenant sebelumnya mundur yang masih bisa diajukan.`}
        </Alert>
      )}
      {galatBooth && (
        <Alert warna="warn" className="mt-5">
          Status booth belum bisa disegarkan. Yang tampil adalah data terakhir.
        </Alert>
      )}

      {/* Guard Panitia / Dibatasi */}
      {(peranPanitia || alasanDibatasi) && (
        <div className="mt-5">
          <Alert
            warna={peranPanitia ? 'info' : 'bad'}
            judul={
              peranPanitia
                ? 'Kamu Ketua atau panitia di acara ini'
                : 'Pengajuanmu di acara ini dibatasi Ketua'
            }
          >
            {peranPanitia
              ? 'Ketua dan panitia tidak boleh mengajukan booth di acara tempatnya bertugas.'
              : `Alasan pembatasan: ${alasanDibatasi}`}
          </Alert>
        </div>
      )}

      <div className="mt-7 grid items-start gap-6 lg:grid-cols-12">
        {/* Form Kiri (D04 & D28) */}
        <Card className="p-6 sm:p-8 lg:col-span-8">
          <form onSubmit={kirim} noValidate className="space-y-6">
            {daftarGalat.length > 0 && (
              <Alert
                warna="bad"
                judul={`${daftarGalat.length} isian perlu diperbaiki`}
              >
                Periksa kolom bertanda merah di bawah. Isian lain tetap tersimpan.
              </Alert>
            )}
            {galatServer && <Alert warna="bad" judul="Pengajuan belum berhasil">{galatServer}</Alert>}

            <div>
              <h2 className="font-display text-xl font-bold text-ink">Data usaha</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Nama usaha" error={errField.nama}>
                  <Input
                    placeholder="Es Kopi Rindu"
                    value={namaUsaha}
                    error={Boolean(errField.nama)}
                    onChange={ubah('nama')}
                  />
                </Field>

                <Field label="Kategori" error={errField.kategori}>
                  <Select
                    value={f.kategori}
                    error={Boolean(errField.kategori)}
                    onChange={ubah('kategori')}
                  >
                    {KATEGORI.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <div className="mt-4">
                <Field label="Deskripsi singkat" error={errField.deskripsi}>
                  <div className="relative">
                    <Textarea
                      rows={3}
                      maxLength={300}
                      placeholder="Ceritakan produkmu dalam 1–2 kalimat, kisaran harga, dan kebutuhan khusus…"
                      value={f.deskripsi}
                      error={Boolean(errField.deskripsi)}
                      onChange={ubah('deskripsi')}
                      className="pb-7"
                    />
                    <span className="pointer-events-none absolute bottom-2.5 left-3.5 text-[11px] text-muted">
                      {f.deskripsi.length} / 300 karakter
                    </span>
                  </div>
                </Field>
              </div>

              <div className="mt-4">
                <Field label="Nomor WhatsApp" error={errField.wa}>
                  <Input
                    type="tel"
                    placeholder="0857-0000-4321"
                    value={f.wa}
                    error={Boolean(errField.wa)}
                    onChange={ubah('wa')}
                  />
                </Field>
              </div>
            </div>

            {/* Bagian Proposal PDF Dropzone (D04 & D28) */}
            <div className="space-y-3 pt-2">
              <h2 className="font-display text-xl font-bold text-ink">Proposal</h2>

              <div
                onDragOver={(e) => { e.preventDefault(); setSeret(true) }}
                onDragLeave={() => setSeret(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setSeret(false)
                  pilihProposal(e.dataTransfer.files?.[0])
                }}
                onClick={() => inputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-9 text-center transition ${
                  seret
                    ? 'border-primary bg-primary-soft'
                    : errField.file && !file
                      ? 'border-danger bg-danger-soft/30'
                      : 'border-primary/40 bg-[#221F1A] hover:border-primary hover:bg-primary-soft/65'
                }`}
              >
                <Icon name="upload" size={22} className="text-primary" />
                <p className="mt-2.5 text-sm font-semibold text-ink">
                  Tarik file PDF ke sini atau pilih file
                </p>
                <p className="mt-1 text-xs text-muted">1 file PDF, maksimal 5 MB</p>
                <input
                  ref={inputRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => pilihProposal(e.target.files?.[0] ?? null)}
                />
              </div>

              {file && (
                <div
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                    errField.file
                      ? 'border-danger bg-danger-soft/45'
                      : 'border-line bg-[#151413]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-danger-soft text-danger-ink">
                      <Icon name="file" size={17} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{file.name}</p>
                      <p className={`text-xs ${errField.file ? 'text-danger-ink' : 'text-tersedia-ink'}`}>
                        {ukuranFile(file.size)} · {errField.file ? errField.file.toLowerCase() : 'siap dikirim'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Hapus file proposal"
                    onClick={() => {
                      setFile(null)
                      setErrField((p) => ({ ...p, file: '' }))
                      if (inputRef.current) inputRef.current.value = ''
                    }}
                    className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-ink"
                  >
                    <Icon name="x" size={16} />
                  </button>
                </div>
              )}
              {errField.file && !file && <p className="text-xs text-danger-ink">{errField.file}</p>}
            </div>

            {/* Persetujuan Ketentuan */}
            <div>
              <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-ink-2 select-none">
                <input
                  type="checkbox"
                  checked={setuju}
                  onChange={(e) => {
                    setSetuju(e.target.checked)
                    if (errField.setuju) setErrField((p) => ({ ...p, setuju: '' }))
                  }}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-line bg-surface accent-primary"
                />
                <span>
                  Saya sudah membaca ketentuan sewa: tidak ada pengembalian dana jika saya mengundurkan diri, dan pengembalian penuh jika panitia membatalkan acara.
                </span>
              </label>
              {errField.setuju && <p className="mt-1.5 text-xs text-danger-ink">{errField.setuju}</p>}
            </div>

            {/* Aksi */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                type="submit"
                size="lg"
                loading={loading}
                disabled={Boolean(peranPanitia || alasanDibatasi || pendaftaranTutup || errField.file)}
              >
                Kirim pengajuan
              </Button>
              <ButtonLink href={`/acara/${acara.slug}`} varian="ghost" size="lg">
                Batal
              </ButtonLink>
            </div>
          </form>
        </Card>

        {/* Sidebar Kanan: Booth Dipilih + Setelah Kamu Kirim (D04) */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
          <Card>
            <p className="text-xs font-medium text-muted">Booth dipilih</p>
            {booth ? (
              <>
                <div className="mt-3 flex items-center gap-3.5">
                  <BoothChip code={booth.code} ukuran={ukuran} status={booth.status} selected />
                  <div className="min-w-0">
                    <p className="font-display text-base font-bold text-ink">
                      {booth.code} · Baris {baris}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-ink-2">
                      {booth.facilities?.length
                        ? booth.facilities.map(labelFasilitas).join(', ')
                        : 'Fasilitas standar'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setPilihBoothModal((v) => !v)}
                      className="mt-1 text-xs font-semibold text-primary hover:underline"
                    >
                      Ganti booth
                    </button>
                  </div>
                </div>

                {pilihBoothModal && (
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-line bg-[#151413] p-2.5">
                    {booths
                      .filter((b) => bolehDiajukan(acara, b))
                      .map((b) => (
                        <button
                          key={b.booth_id}
                          type="button"
                          onClick={() => {
                            setBoothId(b.booth_id)
                            setPilihBoothModal(false)
                            setErrField((p) => ({ ...p, booth: '' }))
                          }}
                          className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                            b.booth_id === boothId
                              ? 'border-primary bg-primary text-[#131312]'
                              : 'border-tersedia/40 bg-tersedia-soft text-tersedia-ink hover:border-tersedia'
                          }`}
                        >
                          {b.code}
                        </button>
                      ))}
                  </div>
                )}

                <div className="mt-5 flex items-baseline justify-between border-t border-line pt-4">
                  <span className="text-xs text-muted">Harga sewa</span>
                  <span className="font-display text-2xl font-extrabold text-ink">
                    {rupiah(booth.price)}
                  </span>
                </div>
                <p className="mt-2 text-xs text-muted">
                  Harga ini dikunci ke pengajuanmu saat dikirim.
                </p>
              </>
            ) : (
              <div className="mt-3 space-y-3">
                <p className="text-sm text-ink-2">Belum ada booth tersedia yang dipilih.</p>
                <ButtonLink href={`/acara/${acara.slug}`} varian="secondary" size="sm">
                  Pilih dari denah
                </ButtonLink>
              </div>
            )}
            {errField.booth && <p className="mt-2 text-xs text-danger-ink">{errField.booth}</p>}
          </Card>

          <Card>
            <h2 className="font-display text-base font-bold text-ink">Setelah kamu kirim</h2>
            <ol className="mt-4 space-y-4">
              {[
                {
                  no: 1,
                  aktif: true,
                  judul: 'Menunggu Review',
                  ket: 'Ketua meninjau proposal. Kamu masih bisa menarik pengajuan.',
                },
                {
                  no: 2,
                  judul: 'Disetujui',
                  ket: 'Booth jadi Dipesan, tagihan muncul di Pengajuan Saya.',
                },
                {
                  no: 3,
                  judul: 'Bayar dalam 2×24 jam',
                  ket: 'Transfer lalu unggah bukti.',
                },
                {
                  no: 4,
                  judul: 'Terkonfirmasi',
                  ket: 'Surat konfirmasi dikirim ke email.',
                },
              ].map((s) => (
                <li key={s.no} className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                      s.aktif
                        ? 'bg-primary text-[#131312]'
                        : 'border border-line bg-surface-2 text-muted'
                    }`}
                  >
                    {s.no}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">{s.judul}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">{s.ket}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </Layout>
  )
}

export default FormAjukan
