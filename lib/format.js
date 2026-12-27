// Format angka dan tanggal gaya Indonesia (zona waktu WIB).
export const rupiah = (n) => 'Rp' + new Intl.NumberFormat('id-ID').format(Number(n ?? 0))

export const rupiahSingkat = (n) => {
  const num = Number(n ?? 0)
  if (num >= 1_000_000) {
    const jt = num / 1_000_000
    return `Rp${Number.isInteger(jt) ? jt : jt.toFixed(1).replace('.', ',')}jt`
  }
  if (num >= 1_000) return `Rp${Math.round(num / 1_000)}rb`
  return rupiah(num)
}

export const tanggal = (d) =>
  new Intl.DateTimeFormat('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta',
  }).format(new Date(d))

export const tanggalPendek = (d) =>
  new Intl.DateTimeFormat('id-ID', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta',
  }).format(new Date(d))

export const tanggalJam = (d) =>
  new Intl.DateTimeFormat('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
  }).format(new Date(d)) + ' WIB'

export const tanggalJamPendek = (d) =>
  new Intl.DateTimeFormat('id-ID', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
  }).format(new Date(d)) + ' WIB'

// Contoh: 11.01.2027 (dipakai di cap)
export const tanggalAngka = (d) =>
  new Intl.DateTimeFormat('id-ID', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Jakarta',
  }).format(new Date(d)).replace(/\//g, '.')

// Contoh: 3×2,5 m. Kosong bila ukurannya belum diketahui.
export const ukuranMeter = (lebar, panjang) => {
  if (!Number(lebar) || !Number(panjang)) return ''
  const angka = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 })
  return `${angka.format(lebar)}×${angka.format(panjang)} m`
}

export const ukuranFile = (bytes) => {
  if (!bytes && bytes !== 0) return ''
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
