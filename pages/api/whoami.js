// GET /api/whoami -> user yang login + profilnya. Belum login: 401
import { createClient } from '@/lib/supabase/server'

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  const supabase = createClient(req, res)
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims) return res.status(401).json({ user: null })
  const { claims } = data
  const { data: profile } = await supabase
    .from('profiles').select('full_name, phone_wa').eq('id', claims.sub).single()
  return res.status(200).json({ user: { id: claims.sub, email: claims.email }, profile })
}
