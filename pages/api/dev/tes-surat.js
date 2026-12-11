// ROUTE TES (404 di production): membuat Surat Konfirmasi.
// GET  -> data contoh + gambar contoh (?cap=bawaan untuk cap buatan sistem)
// POST -> data dari form /dev/surat: { data, ttd, cap } (ttd & cap berupa data URL PNG/JPG, boleh kosong)
// Nanti versi asli mengambil data dari tabel applications di route /api/letters/[applicationId].
import path from 'path'
import fs from 'fs'
import { renderToBuffer } from '@react-pdf/renderer'
import QRCode from 'qrcode'
import SuratKonfirmasi from '@/lib/pdf/SuratKonfirmasi'
import { DATA_CONTOH } from '@/lib/pdf/contoh'

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } }

const GAMBAR_VALID = /^data:image\/(png|jpeg);base64,/
const MAKS_GAMBAR = 1.4 * 1024 * 1024 // ±1 MB file asli setelah jadi base64

function cekGambar(nilai) {
  if (!nilai) return undefined
  if (typeof nilai !== 'string' || !GAMBAR_VALID.test(nilai)) throw new Error('Gambar harus PNG atau JPG')
  if (nilai.length > MAKS_GAMBAR) throw new Error('Gambar maksimal 1 MB')
  return nilai
}

const gambarContoh = (f) => {
  const p = path.join(process.cwd(), 'public', 'contoh', f)
  return fs.existsSync(p) ? p : undefined
}

export default async function handler(req, res) {
  if (process.env.NODE_ENV === 'production') return res.status(404).end()
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' })

  try {
    let isian = DATA_CONTOH
    let ttd, cap

    if (req.method === 'POST') {
      isian = { ...DATA_CONTOH, ...(req.body?.data ?? {}) }
      isian.nominal = Number(isian.nominal) || 0
      ttd = cekGambar(req.body?.ttd)
      cap = cekGambar(req.body?.cap)
    } else if (req.query.cap !== 'bawaan') {
      ttd = gambarContoh('ttd-contoh.png')
      cap = gambarContoh('cap-contoh.png')
    }

    const situs = process.env.NEXT_PUBLIC_SITE_URL || 'https://campusbooth.vercel.app'
    const linkVerifikasi = `${situs}/verifikasi/${isian.nomor}`
    const qr = await QRCode.toDataURL(linkVerifikasi, {
      margin: 0, width: 320, color: { dark: '#1A1816', light: '#F4EFE6' },
    })

    const data = {
      ...isian,
      linkVerifikasi,
      diterbitkanPada: new Date().toISOString(),
      penandatangan: isian.penandatanganNama
        ? { nama: isian.penandatanganNama, jabatan: isian.penandatanganJabatan }
        : undefined,
    }

    const pdf = await renderToBuffer(<SuratKonfirmasi data={data} qr={qr} ttd={ttd} cap={cap} />)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `inline; filename="Surat-Konfirmasi-${isian.nomor}.pdf"`)
    return res.status(200).send(pdf)
  } catch (e) {
    console.error(e)
    return res.status(400).json({ error: e.message })
  }
}