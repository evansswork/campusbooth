// Pengirim email lewat Gmail SMTP (Nodemailer). HANYA dipakai di server (API routes).
import nodemailer from 'nodemailer'

let transporter

function ambilTransporter() {
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
    throw new Error('GMAIL_USER / GMAIL_APP_PASSWORD belum diisi di .env.local / Vercel')
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    })
  }
  return transporter
}

// lampiran: [{ filename, content (Buffer), contentType }]
export async function kirimEmail({ ke, subject, html, text, lampiran = [] }) {
  const info = await ambilTransporter().sendMail({
    from: `"CampusBooth" <${process.env.GMAIL_USER}>`,
    to: ke,
    subject,
    html,
    text,
    attachments: lampiran,
  })
  return info.messageId
}