// Komponen bersama untuk alur Pengajuan Saya, Pembayaran, Surat Konfirmasi, dan Refund.
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  Field,
  Icon,
  Input,
  Select,
  StatusBadge,
  StepTracker,
} from '@/components/ui'
import { bukaFileSementara } from '@/components/ketua/fileSementara'
import { createClient } from '@/lib/supabase/component'
import { BUCKET, PATH, cekFile } from '@/lib/storage'
import { rupiah, tanggal, tanggalJam, tanggalPendek, ukuranFile, ukuranMeter } from '@/lib/format'
import { KETENTUAN } from '@/lib/ketentuan'
import { labelFasilitas, linkWa, STATUS_BUKTI } from '@/lib/label'

export const SELECT_PENGAJUAN =
  '*, events(id, name, slug, start_date, end_date, location, status, registration_closes_at, payment_bank, payment_account_no, payment_account_name, payment_instructions, contact_name, contact_whatsapp, contact_email, area_width_m, area_length_m, cancelled_reason, cancelled_at), booths(id, code, w_pct, h_pct, price, facilities), payment_proofs(*), booth_designs(*), event_feedback(*)'

export const satu = (x) => (Array.isArray(x) ? x[0] : x)

export function ukuranBoothDariEmbed(booth, event) {
  return ukuranMeter(
    (Number(booth?.w_pct) / 100) * Number(event?.area_width_m),
    (Number(booth?.h_pct) / 100) * Number(event?.area_length_m)
  )
}

export function bukaFilePrivat(bucket, path, setGalat) {
  return bukaFileSementara(createClient(), bucket, path, {
    onGalat: (e) => setGalat?.(e.message),
  })
}

export function useWaktuSekarang(intervalMs = 30000) {
  const [now, setNow] = useState(null)
  useEffect(() => {
    const segarkan = () => setNow(Date.now())
    const awal = setTimeout(segarkan, 0)
    const t = setInterval(segarkan, intervalMs)
    return () => {
      clearTimeout(awal)
      clearInterval(t)
    }
  }, [intervalMs])
  return now
}

export function HitungMundur({ sampai }) {
  const now = useWaktuSekarang(1000)
  if (now === null) return <span className="font-mono">menghitung sisa waktu…</span>
  const sisa = new Date(sampai).getTime() - now
  if (sisa <= 0) return <span className="font-semibold text-danger-ink">Tenggat sudah lewat</span>
  const totalMenit = Math.floor(sisa / 60000)
  const jam = Math.floor(totalMenit / 60)
  const menit = totalMenit % 60
  const detik = Math.floor((sisa % 60000) / 1000)
  if (jam >= 24) {
    const hari = Math.floor(jam / 24)
    const sisaJam = jam % 24
    return <span>tersisa {hari} hari {sisaJam} jam</span>
  }
  return (
    <span className="font-mono">
      tersisa {jam} jam {String(menit).padStart(2, '0')} mnt {String(detik).padStart(2, '0')} dtk
    </span>
  )
}

export function RiwayatBuktiBayar({ proofs = [], catatanTambahan }) {
  const [galat, setGalat] = useState('')
  if (!proofs.length) return null

  return (
    <div className="rounded-2xl border border-line bg-[#151412] p-5">
      <h3 className="font-display text-base font-bold text-ink">Riwayat unggahan</h3>
      {galat && <Alert warna="bad" className="mt-3">{galat}</Alert>}
      <ul className="mt-3 space-y-2.5">
        {proofs.map((p) => {
          const nama = String(p.file_path || '').split('/').pop() || 'bukti-transfer'
          return (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-2">
                  <Icon name="image" size={16} />
                </span>
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => bukaFilePrivat(BUCKET.BUKTI_BAYAR, p.file_path, setGalat)}
                    className="block truncate text-left font-semibold text-ink hover:text-primary hover:underline"
                  >
                    {nama}
                  </button>
                  <p className="text-[11px] text-muted">
                    Diunggah {tanggalJam(p.uploaded_at)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge peta={STATUS_BUKTI} status={p.status} />
                <button
                  type="button"
                  onClick={() => bukaFilePrivat(BUCKET.BUKTI_BAYAR, p.file_path, setGalat)}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Lihat
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      {catatanTambahan && (
        <p className="mt-3 text-xs leading-relaxed text-ink-2">{catatanTambahan}</p>
      )}
    </div>
  )
}

// ---------------- Blok Pembayaran & Unggah Ulang (D05, D12, M07) ----------------

export function BlokPembayaran({ app, segar, modeHalamanPenuh = false }) {
  const ev = satu(app.events)
  const booth = satu(app.booths)
  const proofs = [...(app.payment_proofs || [])].sort(
    (a, b) => new Date(b.uploaded_at) - new Date(a.uploaded_at)
  )
  const terakhir = proofs[0]
  const ditolak = terakhir?.status === 'rejected'
  const tenggat = ditolak && terakhir.resubmit_deadline ? terakhir.resubmit_deadline : app.payment_deadline
  const now = useWaktuSekarang(15000)
  const lewatTenggat = tenggat && now !== null ? now > new Date(tenggat).getTime() : false

  const [file, setFile] = useState(null)
  const [setuju, setSetuju] = useState(false)
  const [disalin, setDisalin] = useState(false)
  const [galat, setGalat] = useState('')
  const [berhasil, setBerhasil] = useState(false)
  const [loading, setLoading] = useState(false)
  const inputRef = useRef(null)

  async function salinRekening() {
    if (!ev?.payment_account_no || typeof navigator === 'undefined') return
    try {
      await navigator.clipboard.writeText(ev.payment_account_no)
      setDisalin(true)
      setTimeout(() => setDisalin(false), 2000)
    } catch {}
  }

  function pilihBerkas(f) {
    if (!f) return
    const salah = cekFile(BUCKET.BUKTI_BAYAR, f)
    if (salah) {
      setGalat(salah)
      return
    }
    setGalat('')
    setFile(f)
  }

  async function kirim(e) {
    e.preventDefault()
    setGalat('')
    if (lewatTenggat) return setGalat('Tenggat pembayaran sudah lewat.')
    const salah = cekFile(BUCKET.BUKTI_BAYAR, file)
    if (salah) return setGalat(salah)
    if (!setuju) return setGalat('Centang persetujuan syarat dan ketentuan terlebih dahulu.')

    setLoading(true)
    const supabase = createClient()
    const path = PATH.buktiBayar(app.event_id, app.id, file)
    const up = await supabase.storage.from(BUCKET.BUKTI_BAYAR).upload(path, file)
    if (up.error) {
      setLoading(false)
      return setGalat(`Unggahan gagal: ${up.error.message}. File belum terkirim, coba lagi.`)
    }
    const { error } = await supabase.rpc('submit_payment_proof', {
      p_application_id: app.id,
      p_file_path: path,
      p_accept_terms: true,
    })
    setLoading(false)
    if (error) return setGalat(error.message)
    setFile(null)
    setBerhasil(true)
    segar?.()
  }

  const nominal = app.amount ?? app.price_snapshot
  const berita = `CB-${booth?.code || 'BOOTH'}-${String(app.business_name || '').replace(/\s+/g, '').slice(0, 14)}`

  return (
    <div className="space-y-4">
      {/* Banner Ditolak (D12) atau Tenggat (D05) */}
      {ditolak ? (
        <Alert warna="bad" judul="Bukti transfer ditolak panitia">
          <p>{terakhir.rejected_reason}</p>
          {tenggat && (
            <p className="mt-1 flex items-center gap-1.5 font-medium">
              <Icon name="clock" size={14} />
              <span>Unggah ulang sebelum {tanggalJam(tenggat)} (<HitungMundur sampai={tenggat} />)</span>
            </p>
          )}
        </Alert>
      ) : tenggat ? (
        <Alert
          warna={lewatTenggat ? 'bad' : 'warn'}
          judul={
            lewatTenggat
              ? `Tenggat pembayaran ${tanggalJam(tenggat)} sudah terlewati`
              : `Unggah bukti sebelum ${tanggalJam(tenggat)}`
          }
        >
          {!lewatTenggat && (
            <p className="font-medium text-ink">
              Sisa waktu: <HitungMundur sampai={tenggat} />
            </p>
          )}
          <p className="mt-0.5">
            Lewat tenggat tanpa bukti, sistem atau Ketua dapat membatalkan reservasi dan booth kembali Tersedia.
          </p>
        </Alert>
      ) : null}

      {berhasil && (
        <Alert warna="ok" judul="Bukti pembayaran terkirim">
          Status berubah menjadi Pembayaran Sedang Diverifikasi. Panitia akan memeriksa bukti transfermu.
        </Alert>
      )}

      {/* Kartu Champagne Total Tagihan pada layar bayar khusus (M07) */}
      {modeHalamanPenuh && (
        <div className="rounded-3xl bg-gradient-to-br from-[#EADAC1] to-[#C9A97A] p-6 text-[#131312] shadow-xl">
          <p className="text-[11px] font-bold tracking-[0.2em] uppercase opacity-75">Total Tagihan</p>
          <p className="mt-1 font-display text-4xl font-extrabold">{rupiah(nominal)}</p>
          {tenggat && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#131312]/12 px-3 py-1 text-xs font-semibold">
              <Icon name="clock" size={14} />
              <span><HitungMundur sampai={tenggat} /> · tenggat {tanggalJam(tenggat)}</span>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Kiri: Tagihan (D05) atau Riwayat Unggahan saat ditolak (D12) */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-line bg-[#151412] p-5">
            <p className="text-xs font-semibold text-ink-2">
              {modeHalamanPenuh ? 'Transfer ke' : 'Tagihan'}
            </p>
            {!modeHalamanPenuh && (
              <p className="mt-1 font-display text-3xl font-extrabold text-ink sm:text-4xl">
                {rupiah(nominal)}
              </p>
            )}

            <dl className="mt-4 divide-y divide-line text-xs sm:text-sm">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-muted">Bank</dt>
                <dd className="font-semibold text-ink">{ev?.payment_bank || '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-muted">No. rekening</dt>
                <dd className="flex items-center gap-2 font-mono font-semibold text-ink">
                  <span>{ev?.payment_account_no || '—'}</span>
                  {ev?.payment_account_no && (
                    <button
                      type="button"
                      onClick={salinRekening}
                      className="rounded-full border border-primary/40 px-2.5 py-0.5 font-sans text-[11px] font-semibold text-primary hover:bg-primary-soft"
                    >
                      {disalin ? 'Tersalin' : 'Salin'}
                    </button>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-muted">Atas nama</dt>
                <dd className="text-right font-semibold text-ink">{ev?.payment_account_name || '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-muted">Berita transfer</dt>
                <dd className="text-right font-mono text-xs font-semibold text-ink">{berita}</dd>
              </div>
            </dl>

            {ev?.payment_instructions && (
              <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-ink-2">
                {ev.payment_instructions}
              </p>
            )}
          </div>

          {proofs.length > 0 && (
            <RiwayatBuktiBayar
              proofs={proofs}
              catatanTambahan={
                ditolak
                  ? `Yang perlu dilakukan: pastikan nominal transfer sesuai tagihan ${rupiah(nominal)}, lalu unggah bukti terbaru yang jelas.`
                  : null
              }
            />
          )}
        </div>

        {/* Kanan: Form Unggah Bukti Transfer (D05 & D12) */}
        <form onSubmit={kirim} className="flex flex-col justify-between rounded-2xl border border-line bg-[#181715] p-5">
          <div className="space-y-4">
            <h3 className="font-display text-base font-bold text-ink">
              {ditolak ? 'Unggah bukti baru' : 'Unggah bukti transfer'}
            </h3>

            {galat && <Alert warna="bad">{galat}</Alert>}

            <div
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                pilihBerkas(e.dataTransfer.files?.[0])
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-primary/40 bg-[#221F1A] px-5 py-8 text-center transition hover:border-primary hover:bg-primary-soft/60"
            >
              <Icon name="upload" size={22} className="text-primary" />
              <p className="mt-2 text-sm font-semibold text-ink">
                Pilih foto atau PDF bukti transfer
              </p>
              <p className="mt-1 text-xs text-muted">JPG, PNG, atau PDF · maks. 5 MB</p>
              <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,application/pdf"
                className="hidden"
                onChange={(e) => pilihBerkas(e.target.files?.[0] ?? null)}
              />
            </div>

            {file && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-tersedia/35 bg-tersedia-soft/65 px-3.5 py-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Icon name="image" size={16} className="text-tersedia-ink" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{file.name}</p>
                    <p className="text-tersedia-ink">{ukuranFile(file.size)}, siap dikirim</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Batal pilih bukti"
                  onClick={() => {
                    setFile(null)
                    if (inputRef.current) inputRef.current.value = ''
                  }}
                  className="rounded-lg p-1 text-ink-2 hover:text-ink"
                >
                  <Icon name="x" size={15} />
                </button>
              </div>
            )}

            {/* Checkbox Ketentuan WAJIB sebelum tombol kirim aktif */}
            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-ink-2 select-none">
              <input
                type="checkbox"
                checked={setuju}
                onChange={(e) => setSetuju(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-line bg-surface accent-primary"
              />
              <span>Saya sudah membaca dan menyetujui syarat berikut. {KETENTUAN}</span>
            </label>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <Button
              type="submit"
              disabled={!setuju || !file || lewatTenggat}
              loading={loading}
            >
              {ditolak ? 'Kirim bukti baru' : 'Kirim bukti'}
            </Button>
            {ev?.contact_whatsapp && (
              <a
                href={linkWa(ev.contact_whatsapp)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center justify-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink hover:border-primary/45"
              >
                Hubungi panitia
              </a>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}

// ---------------- Blok Surat Konfirmasi & Reservasi Terkonfirmasi (D06) ----------------

export function BlokSuratKonfirmasi({ app, namaPemilik = '', emailPemilik = '' }) {
  const ev = satu(app.events)
  const booth = satu(app.booths)
  const desain = satu(app.booth_designs)
  const fb = satu(app.event_feedback)

  const [pesan, setPesan] = useState(null)
  const [emailTerkirim, setEmailTerkirim] = useState(Boolean(app.letter_emailed_at))
  const [loading, setLoading] = useState(false)
  const [disalin, setDisalin] = useState(false)

  const h1 = ev?.start_date
    ? new Date(new Date(`${ev.start_date}T23:59:59+07:00`).getTime() - 86_400_000)
    : null
  const now = useWaktuSekarang(60000)
  const bisaDesain = h1 ? (now === null || now <= h1.getTime()) && ev?.status === 'published' : false
  const bisaFeedback = ev?.status === 'finished' && !fb

  async function kirimUlang() {
    setLoading(true)
    setPesan(null)
    let r
    try {
      r = await fetch(`/api/letters/${app.id}/resend`, { method: 'POST' })
    } catch {
      return setPesan({ warna: 'bad', teks: 'Tidak bisa menghubungi server. Periksa koneksi internetmu, lalu coba lagi.' })
    } finally {
      setLoading(false)
    }
    if (r.status === 429) {
      return setPesan({
        warna: 'warn',
        teks: 'Email baru saja dikirim. Tunggu 2 menit sebelum mengirim ulang.',
      })
    }
    const j = await r.json().catch(() => ({}))
    if (!r.ok) {
      return setPesan({ warna: 'bad', teks: j.error || 'Gagal mengirim ulang email.' })
    }
    setEmailTerkirim(true)
    setPesan({ warna: 'ok', teks: `Surat konfirmasi sudah dikirim ulang ke ${j.ke || 'email kamu'}.` })
  }

  async function salinNomor() {
    if (!app.reservation_number || typeof navigator === 'undefined') return
    try {
      await navigator.clipboard.writeText(app.reservation_number)
      setDisalin(true)
      setTimeout(() => setDisalin(false), 2000)
    } catch {}
  }

  const ukuran = ukuranBoothDariEmbed(booth, ev)
  const fas = booth?.facilities?.length ? booth.facilities.map(labelFasilitas).join(', ') : ''
  const rentang =
    ev?.end_date && ev.end_date !== ev.start_date
      ? `${tanggal(ev.start_date)} – ${tanggal(ev.end_date)}`
      : ev?.start_date
        ? tanggal(ev.start_date)
        : '—'

  return (
    <div className="space-y-5">
      {/* Banner hijau konfirmasi (D06) */}
      <Alert
        warna="ok"
        judul={`Booth ${booth?.code || ''} resmi milikmu untuk ${ev?.name || 'acara ini'}`}
      >
        {app.verified_at ? `Pembayaran diverifikasi ${tanggalJam(app.verified_at)}. ` : ''}
        {emailTerkirim
          ? `Surat konfirmasi sudah dikirim ke ${emailPemilik || 'email tenant'}.`
          : 'Surat konfirmasi belum terkirim ke email. Unduh PDF di bawah atau tekan Kirim ulang email.'}
      </Alert>

      {desain?.reset_at && (
        <Alert warna="bad" judul="Tampilan booth-mu direset Ketua">
          Alasan: {desain.reset_reason}.{' '}
          {bisaDesain && h1 ? `Kamu masih bisa mengubahnya sampai ${tanggalPendek(h1)}.` : ''}
        </Alert>
      )}

      {pesan && <Alert warna={pesan.warna}>{pesan.teks}</Alert>}

      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Kiri: Pratinjau Kertas Gading Surat Konfirmasi (D06) */}
        <div className="rounded-2xl border border-line bg-[#181715] p-5 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-bold text-ink">
              Surat Konfirmasi Reservasi Booth
            </h3>
            <div className="flex flex-wrap gap-2">
              <a
                href={`/api/letters/${app.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold text-ink hover:border-primary/45"
              >
                <Icon name="eye" size={14} /> Lihat Surat
              </a>
              <a
                href={`/api/letters/${app.id}?unduh=1`}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-[#131312] hover:bg-primary-hover"
              >
                <Icon name="download" size={14} /> Unduh PDF
              </a>
              <Button varian="secondary" size="sm" onClick={kirimUlang} loading={loading}>
                Kirim ulang email
              </Button>
            </div>
          </div>

          {/* Kertas Gading #F4EFE6 */}
          <div className="rounded-2xl bg-[#F4EFE6] p-6 text-[#1A1816] shadow-inner sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#1A1816] pb-4">
              <div className="flex items-center gap-2">
                <span className="grid grid-cols-2 gap-0.5" aria-hidden="true">
                  <span className="h-2 w-2 rounded-[2px] border border-[#8C7A57]" />
                  <span className="h-2 w-2 rounded-[2px] bg-[#8C7A57]" />
                  <span className="h-2 w-2 rounded-[2px] border border-[#8C7A57]" />
                  <span className="h-2 w-2 rounded-[2px] border border-[#8C7A57]" />
                </span>
                <span className="font-display text-xs tracking-[0.16em] uppercase">
                  <span className="font-medium">CAMPUS</span>
                  <span className="font-extrabold">BOOTH</span>
                </span>
              </div>
              <div className="text-right">
                <p className="text-[10px] text-[#6E675C]">No. reservasi</p>
                <button
                  type="button"
                  onClick={salinNomor}
                  title="Klik untuk menyalin nomor reservasi"
                  className="font-mono text-xs font-bold text-[#1A1816] hover:underline"
                >
                  {app.reservation_number} {disalin ? '✓' : ''}
                </button>
              </div>
            </div>

            <h4 className="mt-4 font-display text-sm font-extrabold tracking-wide uppercase">
              SURAT KONFIRMASI RESERVASI BOOTH
            </h4>

            <dl className="mt-3 divide-y divide-[#DDD5C8] text-xs">
              {[
                ['Nama usaha', namaPemilik ? `${app.business_name} (${namaPemilik})` : app.business_name],
                ['Acara', ev?.name || '—'],
                ['Tanggal & lokasi', `${rentang} · ${ev?.location || ''}`],
                ['Kode booth', [booth?.code, ukuran, fas].filter(Boolean).join(' · ')],
                ['Nominal dibayar', rupiah(app.amount ?? app.price_snapshot)],
                ['Tanggal verifikasi', app.verified_at ? tanggal(app.verified_at) : '—'],
                [
                  'Kontak panitia',
                  [ev?.contact_name, ev?.contact_whatsapp && `WhatsApp ${ev.contact_whatsapp}`]
                    .filter(Boolean)
                    .join(' · ') || '—',
                ],
              ].map(([k, v]) => (
                <div key={k} className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3">
                  <dt className="text-[#6E675C]">{k}</dt>
                  <dd className="font-semibold text-[#1A1816] sm:col-span-2">{v}</dd>
                </div>
              ))}
            </dl>

            <p className="mt-4 text-[11px] leading-relaxed text-[#5C574F]">{KETENTUAN}</p>

            {app.reservation_number && (
              <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#DDD5C8] bg-[#FBF8F2] p-3">
                <Link
                  href={`/verifikasi/${encodeURIComponent(app.reservation_number)}`}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-[#DDD5C8] bg-white text-[#1A1816]"
                  aria-label="Buka halaman verifikasi surat"
                >
                  <Icon name="shield" size={20} />
                </Link>
                <div className="min-w-0 text-xs">
                  <p className="font-bold text-[#1A1816]">Cek keaslian surat</p>
                  <Link
                    href={`/verifikasi/${encodeURIComponent(app.reservation_number)}`}
                    className="block truncate text-[#5C574F] hover:underline"
                  >
                    /verifikasi/{app.reservation_number}
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Kanan: Kartu Aksi Kustomisasi Booth, Feedback, & Mengundurkan Diri (D06) */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-line bg-[#181715] p-5">
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Icon name="palette" size={18} />
            </div>
            <h4 className="font-display text-base font-bold text-ink">Atur tampilan booth-mu</h4>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-2">
              Pilih template, warna, logo, dan papan nama. Hasilnya tampil di denah 3D untuk pengunjung.
              {h1 ? ` Bisa diubah sampai ${tanggalPendek(h1)} pukul 23.59 WIB.` : ''}
            </p>
            <ButtonLink
              href={`/pengajuan/${app.id}/kustomisasi`}
              varian={bisaDesain ? 'primary' : 'secondary'}
              className="mt-4 w-full"
            >
              {bisaDesain ? 'Atur tampilan booth' : 'Lihat tampilan booth'}
            </ButtonLink>
          </div>

          {bisaFeedback && (
            <div className="rounded-2xl border border-primary/35 bg-primary-soft/55 p-5">
              <h4 className="font-display text-base font-bold text-ink">Acara telah selesai</h4>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">
                Bagikan penilaianmu tentang keramaian, fasilitas, dan pengelolaan {ev?.name}.
              </p>
              <ButtonLink href={`/pengajuan/${app.id}/feedback`} className="mt-3.5 w-full">
                Beri feedback
              </ButtonLink>
            </div>
          )}

          <div className="rounded-2xl border border-line bg-[#181715] p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <Icon name="alert" size={16} className="text-muted" />
              <span>Perlu mengundurkan diri?</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-2">
              Hubungi Ketua lewat kontak resmi. Reservasi akan ditandai Mengundurkan Diri tanpa pengembalian dana.
            </p>
            {ev?.contact_whatsapp && (
              <a
                href={linkWa(ev.contact_whatsapp)}
                target="_blank"
                rel="noreferrer"
                className="mt-3.5 inline-flex h-10 w-full items-center justify-center rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink hover:border-primary/45"
              >
                Hubungi panitia
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------------- Blok Rekening & Pelacakan Refund (D09) ----------------

const BANK_POPULER = ['BCA', 'BRI', 'BNI', 'Bank Mandiri', 'BSI', 'CIMB Niaga', 'Bank Jago', 'SeaBank', 'Lainnya']

export function BlokRefund({ app, segar }) {
  const ev = satu(app.events)
  const sudahSelesai = app.status === 'refunded'
  const sudahIsiRekening = Boolean(app.refund_bank && app.refund_account_no)

  const [bankPilihan, setBankPilihan] = useState(
    app.refund_bank && !BANK_POPULER.includes(app.refund_bank) ? 'Lainnya' : app.refund_bank || 'BCA'
  )
  const [bankLain, setBankLain] = useState(
    app.refund_bank && !BANK_POPULER.includes(app.refund_bank) ? app.refund_bank : ''
  )
  const [noRek, setNoRek] = useState(app.refund_account_no || '')
  const [namaRek, setNamaRek] = useState(app.refund_account_name || '')
  const [editMode, setEditMode] = useState(!sudahIsiRekening)
  const [galat, setGalat] = useState('')
  const [ok, setOk] = useState(false)
  const [loading, setLoading] = useState(false)

  const stepIndex = sudahSelesai ? 4 : sudahIsiRekening ? 2 : 1
  const nominal = app.amount ?? app.price_snapshot

  async function kirim(e) {
    e.preventDefault()
    setGalat('')
    setOk(false)
    const bankFinal = (bankPilihan === 'Lainnya' ? bankLain : bankPilihan).trim()
    if (!bankFinal) return setGalat('Pilih atau isi nama bank tujuan.')
    if (!noRek.trim()) return setGalat('Nomor rekening wajib diisi.')
    if (!namaRek.trim()) return setGalat('Nama pemilik rekening wajib diisi.')

    setLoading(true)
    const { error } = await createClient().rpc('submit_refund_account', {
      p_application_id: app.id,
      p_bank: bankFinal,
      p_account_no: noRek.trim(),
      p_account_name: namaRek.trim(),
    })
    setLoading(false)
    if (error) return setGalat(error.message)
    setOk(true)
    setEditMode(false)
    segar?.()
  }

  return (
    <div className="space-y-5">
      {sudahSelesai ? (
        <Alert warna="ok" judul={`Refund ${rupiah(nominal)} sudah ditransfer`}>
          Pengembalian dana penuh telah diselesaikan panitia
          {app.refunded_at ? ` pada ${tanggalJam(app.refunded_at)}` : ''}.
        </Alert>
      ) : (
        <Alert
          warna="warn"
          judul={`Acara dibatalkan oleh panitia${ev?.cancelled_at ? ` pada ${tanggalPendek(ev.cancelled_at)}` : ''}`}
        >
          {ev?.cancelled_reason ? `Alasan: ${ev.cancelled_reason}. ` : ''}
          Sesuai ketentuan, dana {rupiah(nominal)} dikembalikan penuh.{' '}
          {sudahIsiRekening
            ? 'Rekening tujuan sudah diterima dan sedang diproses panitia.'
            : 'Isi rekening tujuan agar panitia bisa mentransfer.'}
        </Alert>
      )}

      {/* 4-Step Refund Tracker (D09) */}
      <StepTracker
        steps={[
          { label: 'Acara dibatalkan' },
          { label: 'Isi rekening' },
          { label: 'Panitia transfer' },
          { label: 'Refund Selesai' },
        ]}
        currentIndex={stepIndex}
      />

      {galat && <Alert warna="bad">{galat}</Alert>}
      {ok && <Alert warna="ok">Data rekening refund berhasil disimpan.</Alert>}

      {sudahSelesai ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-[#151412] p-5 text-sm">
          <div>
            <p className="text-xs text-muted">Ditransfer ke rekening</p>
            <p className="mt-1 font-semibold text-ink">
              {app.refund_bank} · <span className="font-mono">{app.refund_account_no}</span> a.n. {app.refund_account_name}
            </p>
          </div>
          {app.refund_proof_path && (
            <Button
              varian="primary"
              onClick={() => bukaFilePrivat(BUCKET.BUKTI_REFUND, app.refund_proof_path, setGalat)}
            >
              <Icon name="eye" size={16} /> Lihat bukti refund
            </Button>
          )}
        </div>
      ) : !editMode && sudahIsiRekening ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-[#151412] p-5 text-sm">
          <div>
            <p className="text-xs text-muted">Rekening tujuan refund terkirim</p>
            <p className="mt-1 font-semibold text-ink">
              {app.refund_bank} · <span className="font-mono">{app.refund_account_no}</span> a.n. {app.refund_account_name}
            </p>
            <p className="mt-1 text-xs text-muted">
              Panitia sedang memproses pengembalian dana {rupiah(nominal)}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button varian="secondary" size="sm" onClick={() => setEditMode(true)}>
              Ubah rekening
            </Button>
            {ev?.contact_whatsapp && (
              <a
                href={linkWa(ev.contact_whatsapp)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center justify-center rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold text-ink hover:border-primary/45"
              >
                Hubungi panitia
              </a>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={kirim} className="rounded-2xl border border-line bg-[#151412] p-5 space-y-4">
          <h3 className="font-display text-base font-bold text-ink">Rekening tujuan refund</h3>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Field label="Bank">
                <Select value={bankPilihan} onChange={(e) => setBankPilihan(e.target.value)}>
                  {BANK_POPULER.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </Select>
              </Field>
              {bankPilihan === 'Lainnya' && (
                <Input
                  required
                  placeholder="Tulis nama bank"
                  value={bankLain}
                  onChange={(e) => setBankLain(e.target.value)}
                />
              )}
            </div>

            <Field label="Nomor rekening">
              <Input
                required
                inputMode="numeric"
                placeholder="0123456789"
                value={noRek}
                onChange={(e) => setNoRek(e.target.value)}
              />
            </Field>

            <Field label="Atas nama">
              <Input
                required
                placeholder="Nama pemilik rekening"
                value={namaRek}
                onChange={(e) => setNamaRek(e.target.value)}
              />
            </Field>
          </div>

          <p className="text-xs text-muted">
            Data rekening hanya diminta saat refund dan hanya terlihat oleh kamu, Ketua Acara, panitia verifikasi pembayaran, dan Superadmin.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={loading}>
              Kirim data rekening
            </Button>
            {sudahIsiRekening && (
              <Button type="button" varian="ghost" onClick={() => setEditMode(false)}>
                Batal
              </Button>
            )}
            {ev?.contact_whatsapp && (
              <a
                href={linkWa(ev.contact_whatsapp)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center justify-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink hover:border-primary/45"
              >
                Hubungi panitia
              </a>
            )}
          </div>
        </form>
      )}
    </div>
  )
}
