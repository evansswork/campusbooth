// POST /api/payments/[applicationId]/verify
// Ketua / panitia berizin verifikasi menekan "Verifikasi pembayaran".
// 1. Panggil RPC verify_payment (izin dicek di database).
// 2. Jika jadi Terkonfirmasi: buat PDF surat + kirim email ke tenant.
// Email gagal TIDAK membatalkan verifikasi; tombol "Kirim ulang" memakai /api/letters/[id]/resend.
import { createClient } from '@/lib/supabase/server'
import { statusDariGalatRpc } from '@/lib/surat/akses'
import { kirimSuratKeTenant } from '@/lib/surat/dataSurat'

export const config = { maxDuration: 30 }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const id = String(req.query.applicationId ?? '')
  if (!UUID.test(id)) return res.status(400).json({ error: 'ID pengajuan tidak valid' })

  const supabase = createClient(req, res)
  const { data: auth } = await supabase.auth.getClaims()
  if (!auth?.claims) return res.status(401).json({ error: 'Silakan masuk terlebih dahulu' })

  const { data: pengajuan, error } = await supabase.rpc('verify_payment', { p_application_id: id })
  if (error) return res.status(statusDariGalatRpc(error)).json({ error: error.message })

  // Acara dibatalkan -> status Menunggu Refund, tidak ada surat
  if (pengajuan.status !== 'confirmed') {
    return res.status(200).json({ pengajuan, email: { terkirim: false, alasan: 'Reservasi tidak terkonfirmasi, surat tidak dikirim' } })
  }

  try {
    const hasil = await kirimSuratKeTenant(id)
    return res.status(200).json({ pengajuan, email: { terkirim: true, ke: hasil.ke } })
  } catch (e) {
    console.error('Email surat gagal:', e)
    return res.status(200).json({
      pengajuan,
      email: { terkirim: false, alasan: 'Pembayaran terverifikasi, tetapi email gagal terkirim. Coba kirim ulang.' },
    })
  }
}