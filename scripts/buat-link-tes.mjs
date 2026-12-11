// ALAT TES BACKEND: membuat link email Supabase TANPA mengirim email.
// Pakai: node --env-file=.env.local scripts/buat-link-tes.mjs <email> [recovery|magiclink]
import { createClient } from '@supabase/supabase-js'

const [email, type = 'recovery'] = process.argv.slice(2)
if (!email) {
  console.error('Pakai: node --env-file=.env.local scripts/buat-link-tes.mjs <email> [recovery|magiclink]')
  process.exit(1)
}

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const { data, error } = await admin.auth.admin.generateLink({ type, email })
if (error) {
  console.error('Gagal:', error.message)
  process.exit(1)
}

const url = `http://localhost:3000/api/auth/confirm?token_hash=${data.properties.hashed_token}&type=${type}&next=/dev/terlindungi`
console.log('\nBuka link ini di browser:\n\n' + url + '\n')
