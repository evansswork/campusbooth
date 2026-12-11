// Data Surat Konfirmasi dari database + kirim email ke tenant.
// HANYA server (memakai secret key). Cek akses user dilakukan di API route sebelum memanggil ini.
import { createAdminClient } from '@/lib/supabase/admin'
import { buatPdfSurat } from '@/lib/pdf/buatSurat'
import { kirimSuratKonfirmasi } from '@/lib/email/surat'
import { tanggal } from '@/lib/format'

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

export const situs = () => process.env.NEXT_PUBLIC_SITE_URL || 'https://campusbooth.vercel.app'

export class GalatSurat extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// '2027-03-13' -> { t: 13, b: 2, th: 2027 } (tanpa zona waktu, supaya tanggal tidak bergeser)
const pecah = (d) => {
  const [th, b, t] = String(d).split('-').map(Number)
  return { t, b: b - 1, th }
}

// 13–14 Maret 2027 | 30 Maret – 1 April 2027 | 31 Desember 2026 – 1 Januari 2027
export function rentangTanggal(mulai, selesai, pendek = false) {
  const a = pecah(mulai)
  const z = pecah(selesai)
  const bln = (i) => (pendek ? BULAN[i].slice(0, 3) : BULAN[i])
  const thn = (x) => (pendek ? '' : ` ${x}`)
  if (a.th === z.th && a.b === z.b && a.t === z.t) return `${a.t} ${bln(a.b)}${thn(a.th)}`
  if (a.th === z.th && a.b === z.b) return `${a.t}–${z.t} ${bln(z.b)}${thn(z.th)}`
  if (a.th === z.th) return `${a.t} ${bln(a.b)} – ${z.t} ${bln(z.b)}${thn(z.th)}`
  return `${a.t} ${bln(a.b)}${thn(a.th)} – ${z.t} ${bln(z.b)}${thn(z.th)}`
}

// Sehari sebelum acara, contoh "12 Maret 2027 pukul 23.59 WIB"
function batasH1(mulai) {
  const a = pecah(mulai)
  const h1 = new Date(Date.UTC(a.th, a.b, a.t - 1))
  return `${h1.getUTCDate()} ${BULAN[h1.getUTCMonth()]} ${h1.getUTCFullYear()} pukul 23.59 WIB`
}

const angka = (n) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(n)

async function gambarDataUrl(admin, path) {
  if (!path) return undefined
  const { data, error } = await admin.storage.from('dokumen-acara').download(path)
  if (error || !data) return undefined // surat tetap dibuat dengan cap buatan sistem
  const buf = Buffer.from(await data.arrayBuffer())
  const tipe = path.endsWith('.png') ? 'image/png' : 'image/jpeg'
  return `data:${tipe};base64,${buf.toString('base64')}`
}

// Ambil semua isi surat untuk satu pengajuan
export async function ambilSurat(applicationId) {
  const admin = createAdminClient()

  const { data: app, error } = await admin
    .from('applications')
    .select(`
      id, tenant_id, business_name, status, amount, price_snapshot, reservation_number, verified_at, letter_emailed_at,
      events ( id, name, location, start_date, end_date, status, area_width_m, area_length_m,
               contact_name, contact_whatsapp, signer_name, signer_title, signature_path, stamp_path ),
      booths ( code, w_pct, h_pct, facilities ),
      profiles!applications_tenant_id_fkey ( full_name )
    `)
    .eq('id', applicationId)
    .maybeSingle()

  if (error) throw new Error(`Gagal membaca pengajuan: ${error.message}`)
  if (!app) throw new GalatSurat(404, 'Pengajuan tidak ditemukan')
  if (app.status !== 'confirmed' || !app.reservation_number) {
    throw new GalatSurat(409, 'Surat hanya tersedia untuk reservasi Terkonfirmasi')
  }

  const e = app.events
  const b = app.booths
  const ukuran =
    e.area_width_m && e.area_length_m
      ? `${angka((b.w_pct / 100) * e.area_width_m)} × ${angka((b.h_pct / 100) * e.area_length_m)} m`
      : '-'

  const data = {
    nomor: app.reservation_number,
    namaUsaha: app.business_name,
    namaPemilik: app.profiles?.full_name ?? '-',
    acara: e.name,
    tanggalAcara: rentangTanggal(e.start_date, e.end_date),
    tanggalAcaraPendek: rentangTanggal(e.start_date, e.end_date, true),
    tahunAcara: String(pecah(e.start_date).th),
    lokasi: e.location,
    kodeBooth: b.code,
    ukuran,
    fasilitas: b.facilities?.length ? b.facilities.join(', ') : 'tanpa fasilitas tambahan',
    nominal: app.amount ?? app.price_snapshot,
    diverifikasiPada: app.verified_at,
    kontakNama: e.contact_name || 'Panitia',
    kontakWa: e.contact_whatsapp || '-',
    linkVerifikasi: `${situs()}/verifikasi/${app.reservation_number}`,
    linkKustomisasi: e.status === 'published' ? `${situs()}/pengajuan-saya` : undefined,
    batasKustomisasi: e.status === 'published' ? batasH1(e.start_date) : undefined,
    diterbitkanPada: new Date().toISOString(),
    penandatangan: e.signer_name ? { nama: e.signer_name, jabatan: e.signer_title || `Ketua Panitia, ${e.name}` } : undefined,
  }

  const [ttd, cap] = await Promise.all([gambarDataUrl(admin, e.signature_path), gambarDataUrl(admin, e.stamp_path)])

  return { admin, app, data, ttd, cap }
}

// Buat PDF surat (Buffer)
export async function pdfSurat(applicationId) {
  const { data, ttd, cap } = await ambilSurat(applicationId)
  const pdf = await buatPdfSurat({ data, ttd, cap })
  return { pdf, nomor: data.nomor }
}

// Buat PDF + kirim email ke tenant + catat letter_emailed_at
export async function kirimSuratKeTenant(applicationId) {
  const { admin, app, data, ttd, cap } = await ambilSurat(applicationId)

  const { data: user, error } = await admin.auth.admin.getUserById(app.tenant_id)
  if (error || !user?.user?.email) throw new Error('Email tenant tidak ditemukan')

  const pdf = await buatPdfSurat({ data, ttd, cap })
  await kirimSuratKonfirmasi({ ke: user.user.email, data, pdf })

  const { error: errCatat } = await admin
    .from('applications')
    .update({ letter_emailed_at: new Date().toISOString() })
    .eq('id', applicationId)
  if (errCatat) console.error('Gagal mencatat letter_emailed_at:', errCatat.message)

  return { ke: user.user.email, dikirimPada: tanggal(new Date()) }
}