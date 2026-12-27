// HALAMAN TES: hanya bisa dibuka kalau sudah login (dicek di server).
import Link from 'next/link'
import { requireUser } from '@/lib/supabase/require-user'

export async function getServerSideProps(context) {
  if (process.env.NODE_ENV === 'production') return { notFound: true }
  const auth = await requireUser(context, '/dev/login')
  if (auth.redirect) return auth
  const { supabase, claims } = auth
  const { data: profile } = await supabase.from('profiles').select('full_name').eq('id', claims.sub).single()
  return { props: { email: claims.email ?? null, nama: profile?.full_name ?? null } }
}

export default function Terlindungi({ email, nama }) {
  return (
    <main style={{ maxWidth: 480, margin: '40px auto', fontFamily: 'sans-serif' }}>
      <h1>Halaman terlindungi ✅</h1>
      <p>Login sebagai: {email}</p>
      <p>Nama di profiles: {nama}</p>
      <Link href="/dev/login">Kembali</Link>
    </main>
  )
}
