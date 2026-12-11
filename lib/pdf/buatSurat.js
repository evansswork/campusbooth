// Membuat PDF Surat Konfirmasi (Buffer). Dipakai route unduh surat & pengirim email.
import QRCode from 'qrcode'
import { renderToBuffer } from '@react-pdf/renderer'
import SuratKonfirmasi from './SuratKonfirmasi'

export async function buatPdfSurat({ data, ttd, cap }) {
  const qr = await QRCode.toDataURL(data.linkVerifikasi, {
    margin: 0, width: 320, color: { dark: '#1A1816', light: '#F4EFE6' },
  })
  return renderToBuffer(<SuratKonfirmasi data={data} qr={qr} ttd={ttd} cap={cap} />)
}