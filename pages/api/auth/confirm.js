// GET /api/auth/confirm?token_hash=...&type=...&next=/halaman
// Tujuan semua link di email Supabase (konfirmasi daftar, reset sandi).
// Verifikasi token di server -> buat sesi (cookie) -> arahkan ke `next`.
import { createClient } from '@/lib/supabase/server'
import { tujuanAman } from '@/lib/tujuan'

const TIPE_VALID = ['email', 'signup', 'recovery', 'invite', 'magiclink', 'email_change']

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { token_hash, type, next } = req.query

  if (!token_hash || !TIPE_VALID.includes(type)) {
    return res.redirect(302, '/masuk?error=tautan_tidak_valid')
  }

  const supabase = createClient(req, res)
  const { error } = await supabase.auth.verifyOtp({ type, token_hash })

  if (error) {
    return res.redirect(302, '/masuk?error=tautan_kedaluwarsa')
  }

  return res.redirect(302, tujuanAman(next) ?? '/')
}
