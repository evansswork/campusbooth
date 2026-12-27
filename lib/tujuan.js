// Tujuan redirect dari query `next`. Dipakai halaman Masuk dan /api/auth/confirm.
// Hanya path di situs sendiri yang lolos; selain itu null (cegah open redirect).
const ASAL = 'http://situs.lokal'

export function tujuanAman(next) {
  // Backslash dan karakter kontrol dibaca browser sebagai "/" atau dibuang,
  // jadi "/\\situs-jahat.com" bisa keluar dari situs ini.
  if (typeof next !== 'string' || !next.startsWith('/') || /[\\\u0000-\u001f]/.test(next)) return null
  try {
    const url = new URL(next, ASAL)
    if (url.origin !== ASAL || url.pathname.startsWith('//')) return null
    return url.pathname + url.search + url.hash
  } catch {
    return null
  }
}
