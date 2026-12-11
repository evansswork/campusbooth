// Cek login + hak akses ke satu pengajuan, memakai sesi user (RLS berlaku).
// Yang lolos: tenant pemilik, Ketua / panitia verifikasi acara itu, Superadmin.
import { createClient } from '@/lib/supabase/server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function cekAksesPengajuan(req, res) {
  const id = String(req.query.applicationId ?? '')
  if (!UUID.test(id)) return { galat: [400, 'ID pengajuan tidak valid'] }

  const supabase = createClient(req, res)
  const { data: auth } = await supabase.auth.getClaims()
  if (!auth?.claims) return { galat: [401, 'Silakan masuk terlebih dahulu'] }

  const { data, error } = await supabase
    .from('applications')
    .select('id, tenant_id, status, letter_emailed_at')
    .eq('id', id)
    .maybeSingle()

  if (error) return { galat: [500, error.message] }
  if (!data) return { galat: [404, 'Pengajuan tidak ditemukan'] }

  return { supabase, claims: auth.claims, pengajuan: data, id }
}

// Ubah error RPC Postgres jadi status HTTP
export function statusDariGalatRpc(error) {
  if (error?.code === '42501') return 403
  if (error?.code === 'P0002') return 404
  return 400
}