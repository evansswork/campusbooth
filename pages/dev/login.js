// HALAMAN TES BACKEND (404 di production). Hapus setelah halaman /masuk asli jadi.
import Link from 'next/link'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/component'

export async function getServerSideProps() {
  if (process.env.NODE_ENV === 'production') return { notFound: true }
  return { props: {} }
}

export default function DevLogin() {
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [hasil, setHasil] = useState('')

  async function cekWhoami() {
    const r = await fetch('/api/whoami')
    setHasil(`/api/whoami -> ${r.status}\n` + JSON.stringify(await r.json(), null, 2))
  }
  async function masuk(e) {
    e.preventDefault()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return setHasil('Gagal masuk: ' + error.message)
    await cekWhoami()
  }
  async function keluar() {
    await supabase.auth.signOut()
    await cekWhoami()
  }

  return (
    <main style={{ maxWidth: 480, margin: '40px auto', fontFamily: 'sans-serif' }}>
      <h1>Tes Auth (dev)</h1>
      <form onSubmit={masuk} style={{ display: 'grid', gap: 8 }}>
        <input placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input placeholder="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="submit">Masuk</button>
      </form>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button onClick={cekWhoami}>Cek /api/whoami</button>
        <button onClick={keluar}>Keluar</button>
        <Link href="/dev/terlindungi">Buka halaman terlindungi</Link>
      </div>
      <pre style={{ background: '#111', color: '#0f0', padding: 12, marginTop: 16, whiteSpace: 'pre-wrap' }}>{hasil}</pre>
    </main>
  )
}
