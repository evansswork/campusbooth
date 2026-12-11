// ROUTE TES (404 di production): kirim email surat + PDF contoh ke alamat tertentu.
// Pakai: localhost:3000/api/dev/tes-email?ke=emailkamu@gmail.com
import { DATA_CONTOH } from '@/lib/pdf/contoh'
import { buatPdfSurat } from '@/lib/pdf/buatSurat'
import { kirimSuratKonfirmasi } from '@/lib/email/surat'

const EMAIL_VALID = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default async function handler(req, res) {
  if (process.env.NODE_ENV === 'production') return res.status(404).end()

  const ke = String(req.query.ke ?? '').trim()
  if (!EMAIL_VALID.test(ke)) {
    return res.status(400).json({ error: 'Tambahkan ?ke=emailkamu@gmail.com di URL' })
  }

  try {
    const situs = process.env.NEXT_PUBLIC_SITE_URL || 'https://campusbooth.vercel.app'
    const data = {
      ...DATA_CONTOH,
      linkVerifikasi: `${situs}/verifikasi/${DATA_CONTOH.nomor}`,
      linkKustomisasi: `${situs}/pengajuan-saya`,
      batasKustomisasi: '12 Maret 2027 pukul 23.59',
      diterbitkanPada: new Date().toISOString(),
      penandatangan: { nama: DATA_CONTOH.penandatanganNama, jabatan: DATA_CONTOH.penandatanganJabatan },
    }

    const pdf = await buatPdfSurat({ data })
    const messageId = await kirimSuratKonfirmasi({ ke, data, pdf })
    return res.status(200).json({ terkirim: true, ke, messageId })
  } catch (e) {
    console.error(e)
    return res.status(500).json({ terkirim: false, error: e.message })
  }
}