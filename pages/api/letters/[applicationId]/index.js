// GET /api/letters/[applicationId]          -> tampilkan PDF surat di browser
// GET /api/letters/[applicationId]?unduh=1  -> unduh sebagai file
// Boleh: tenant pemilik, Ketua / panitia verifikasi acara itu, Superadmin.
import { cekAksesPengajuan } from '@/lib/surat/akses'
import { pdfSurat, GalatSurat } from '@/lib/surat/dataSurat'

export const config = { maxDuration: 30 }

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const akses = await cekAksesPengajuan(req, res)
  if (akses.galat) return res.status(akses.galat[0]).json({ error: akses.galat[1] })

  try {
    const { pdf, nomor } = await pdfSurat(akses.id)
    const cara = req.query.unduh ? 'attachment' : 'inline'
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `${cara}; filename="Surat-Konfirmasi-${nomor}.pdf"`)
    res.setHeader('Cache-Control', 'private, no-store')
    return res.status(200).send(pdf)
  } catch (e) {
    if (e instanceof GalatSurat) return res.status(e.status).json({ error: e.message })
    console.error('Gagal membuat surat:', e)
    return res.status(500).json({ error: 'Gagal membuat surat' })
  }
}