// Email "Surat konfirmasi booth" — mengikuti frame D15 di Figma.
// Mengembalikan { subject, html, text }. Semua isian di-escape supaya aman.
import { KETENTUAN } from '../ketentuan.js'
import { rupiah, tanggal } from '../format.js'

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const FONT = "Inter,'Helvetica Neue',Arial,sans-serif"
const FONT_JUDUL = "Montserrat,'Helvetica Neue',Arial,sans-serif"

function logo() {
  const petak = (isi) =>
    `<td width="11" height="11" style="width:11px;height:11px;font-size:0;line-height:0;border-radius:3px;${
      isi ? 'background:#E5D5BC;' : 'border:1.5px solid #E5D5BC;'
    }">&nbsp;</td>`
  const jarak = '<td width="4" style="width:4px;font-size:0;line-height:0;">&nbsp;</td>'
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle" style="padding-right:10px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0">
<tr>${petak(false)}${jarak}${petak(false)}</tr>
<tr><td colspan="3" height="4" style="height:4px;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr>${petak(false)}${jarak}${petak(true)}</tr></table></td>
<td valign="middle" style="font-family:${FONT_JUDUL};font-size:15px;letter-spacing:2px;color:#F2EEE7;white-space:nowrap;"><span style="font-weight:500;">CAMPUS</span><span style="font-weight:800;">BOOTH</span></td>
</tr></table>`
}

function barisTitik() {
  let sel = ''
  for (let i = 0; i < 14; i++) {
    const d = i % 3 === 0 ? 6 : 4
    sel += `<td valign="middle" style="padding-right:13px;"><div style="width:${d}px;height:${d}px;border-radius:50%;background:#E5D5BC;font-size:0;line-height:0;">&nbsp;</div></td>`
  }
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${sel}</tr></table>`
}

function barisInfo(label, nilai) {
  return `<tr>
<td style="font-family:${FONT};font-size:14px;line-height:1.5;color:#1A1816;padding:5px 12px 5px 0;white-space:nowrap;">${esc(label)}</td>
<td align="right" style="font-family:${FONT};font-size:14px;line-height:1.4;font-weight:600;color:#1A1816;padding:5px 0;">${esc(nilai)}</td></tr>`
}

function tombol(href, label, utama) {
  const gaya = utama
    ? 'background:#D9C39E;background-image:linear-gradient(145deg,#F1E6D2 11%,#C9A97A 89%);border:1px solid #C9A97A;'
    : 'background:#F4EFE6;border:1px solid rgba(26,24,22,0.3);'
  return `<a href="${esc(href)}" target="_blank" style="display:inline-block;${gaya}color:#1A1816;text-decoration:none;font-family:${FONT};font-size:14px;font-weight:600;line-height:42px;height:42px;padding:0 20px;border-radius:10px;">${esc(label)}</a>`
}

// d: { nomor, namaUsaha, namaPemilik, acara, tanggalAcara, lokasi, kodeBooth, ukuran, fasilitas,
//      nominal, diverifikasiPada, kontakNama, kontakWa, linkVerifikasi, linkKustomisasi,
//      batasKustomisasi (teks, opsional), namaFile }
export function emailSuratKonfirmasi(d) {
  const sapaan = String(d.namaPemilik ?? '').split(' ')[0] || 'Tenant'
  const booth = [d.kodeBooth, d.ukuran, d.fasilitas].filter(Boolean).join(', ')
  const subject = `Surat konfirmasi booth ${d.kodeBooth}, ${d.acara}`

  const html = `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#EDEDF0;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Pembayaranmu sudah diverifikasi. Booth ${esc(d.kodeBooth)} resmi milik ${esc(d.namaUsaha)}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#EDEDF0;"><tr><td align="center" style="padding:32px 12px 56px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-radius:16px;overflow:hidden;background:#F4EFE6;">
  <tr><td style="background:#0F0F0E;padding:32px 40px 36px;">
    ${logo()}
    <div style="height:20px;line-height:20px;font-size:0;">&nbsp;</div>
    ${barisTitik()}
    <div style="height:20px;line-height:20px;font-size:0;">&nbsp;</div>
    <h1 style="margin:0;font-family:${FONT_JUDUL};font-size:34px;line-height:1.1;font-weight:800;color:#F2EEE7;">Booth ${esc(d.kodeBooth)} resmi milik ${esc(d.namaUsaha)}.</h1>
  </td></tr>
  <tr><td style="padding:32px 40px 18px;font-family:${FONT};font-size:16px;line-height:1.55;color:#1A1816;">
    <p style="margin:0 0 14px;">Halo ${esc(sapaan)},</p>
    <p style="margin:0;">Pembayaranmu sudah diverifikasi panitia. Surat konfirmasi terlampir dan bisa ditunjukkan ke panitia saat bongkar muat barang.</p>
  </td></tr>
  <tr><td style="padding:0 40px 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#EAE3D6;border-radius:12px;"><tr><td style="padding:12px 20px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      ${barisInfo('No. reservasi', d.nomor)}
      ${barisInfo('Acara', d.acara)}
      ${barisInfo('Tanggal', d.tanggalAcara)}
      ${barisInfo('Lokasi', d.lokasi)}
      ${barisInfo('Booth', booth)}
      ${barisInfo('Dibayar', `${rupiah(d.nominal)}, ${tanggal(d.diverifikasiPada)}`)}
    </table></td></tr></table></td></tr>
  <tr><td style="padding:0 40px 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #2E2B27;border-radius:12px;"><tr>
    <td width="40" style="padding:12px 0 12px 16px;"><div style="width:40px;height:40px;border-radius:8px;background:#331A1B;color:#F2A7A9;font-family:${FONT};font-size:11px;font-weight:700;line-height:40px;text-align:center;">PDF</div></td>
    <td style="padding:12px 16px;font-family:${FONT};"><div style="font-size:14px;font-weight:600;color:#1A1816;">${esc(d.namaFile)}</div><div style="font-size:12px;font-weight:500;color:#6E675C;margin-top:2px;">Terlampir di email ini</div></td>
  </tr></table></td></tr>
  <tr><td style="padding:0 40px 14px;">
    ${d.linkKustomisasi ? tombol(d.linkKustomisasi, 'Atur tampilan booth', true) + '&nbsp;&nbsp;' : ''}${tombol(d.linkVerifikasi, 'Cek keaslian surat', !d.linkKustomisasi)}
  </td></tr>
  ${d.batasKustomisasi ? `<tr><td style="padding:0 40px 28px;font-family:${FONT};font-size:14px;line-height:1.5;color:#6E675C;">Kamu bisa mengubah template, warna, logo, dan papan nama booth sampai ${esc(d.batasKustomisasi)}.</td></tr>` : '<tr><td style="height:14px;font-size:0;line-height:0;">&nbsp;</td></tr>'}
  <tr><td style="background:#EAE3D6;padding:20px 40px 24px;font-family:${FONT};font-size:12px;line-height:1.5;color:#5C574F;">
    Pertanyaan? Hubungi ${esc(d.kontakNama)} (panitia) di WhatsApp ${esc(d.kontakWa)}.<br>
    Email otomatis dari CampusBooth. ${esc(KETENTUAN.replace(/^Ketentuan:\s*/, '').replace(/^./, (c) => c.toUpperCase()))}
  </td></tr>
</table></td></tr></table>
</body></html>`

  const text = [
    `Halo ${sapaan},`,
    '',
    `Pembayaranmu sudah diverifikasi panitia. Booth ${d.kodeBooth} resmi milik ${d.namaUsaha}.`,
    'Surat konfirmasi terlampir dan bisa ditunjukkan ke panitia saat bongkar muat barang.',
    '',
    `No. reservasi: ${d.nomor}`,
    `Acara: ${d.acara}`,
    `Tanggal: ${d.tanggalAcara}`,
    `Lokasi: ${d.lokasi}`,
    `Booth: ${booth}`,
    `Dibayar: ${rupiah(d.nominal)}, ${tanggal(d.diverifikasiPada)}`,
    '',
    `Cek keaslian surat: ${d.linkVerifikasi}`,
    '',
    `Pertanyaan? Hubungi ${d.kontakNama} (panitia) di WhatsApp ${d.kontakWa}.`,
    KETENTUAN,
  ].join('\n')

  return { subject, html, text }
}