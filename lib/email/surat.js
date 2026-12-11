// Kirim email "Surat konfirmasi booth" + lampiran PDF.
import { kirimEmail } from './kirim'
import { emailSuratKonfirmasi } from './templateSurat'

export async function kirimSuratKonfirmasi({ ke, data, pdf }) {
  const namaFile = `Surat-Konfirmasi-${data.nomor}.pdf`
  const { subject, html, text } = emailSuratKonfirmasi({ ...data, namaFile })
  return kirimEmail({
    ke,
    subject,
    html,
    text,
    lampiran: [{ filename: namaFile, content: pdf, contentType: 'application/pdf' }],
  })
}
