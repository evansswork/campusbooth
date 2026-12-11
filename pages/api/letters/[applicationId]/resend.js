// POST /api/letters/[applicationId]/resend -> kirim ulang email surat ke tenant
// Boleh: tenant pemilik, Ketua / panitia verifikasi acara itu, Superadmin.
// Dibatasi 1 kali per 2 menit per pengajuan supaya Gmail tidak dianggap spam.
import { cekAksesPengajuan } from '@/lib/surat/akses'
import { kirimSuratKeTenant, GalatSurat } from '@/lib/surat/dataSurat'

export const config = { maxDuration: 30 }

const JEDA_MS = 2 * 60 * 1000

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const akses = await cekAksesPengajuan(req, res)
  if (akses.galat) return res.status(akses.galat[0]).json({ error: akses.galat[1] })

  const terakhir = akses.pengajuan.letter_emailed_at
  if (terakhir && Date.now() - new Date(terakhir).getTime() < JEDA_MS) {
    return res.status(429).json({ error: 'Email baru saja dikirim. Tunggu 2 menit sebelum mengirim ulang.' })
  }

  try {
    const hasil = await kirimSuratKeTenant(akses.id)
    return res.status(200).json({ terkirim: true, ke: hasil.ke })
  } catch (e) {
    if (e instanceof GalatSurat) return res.status(e.status).json({ error: e.message })
    console.error('Kirim ulang surat gagal:', e)
    return res.status(500).json({ error: 'Email gagal terkirim. Coba lagi nanti.' })
  }
}