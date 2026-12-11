// Format angka dan tanggal gaya Indonesia (zona waktu WIB).
export const rupiah = (n) => 'Rp' + new Intl.NumberFormat('id-ID').format(n)

export const tanggal = (d) =>
  new Intl.DateTimeFormat('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta',
  }).format(new Date(d))

export const tanggalJam = (d) =>
  new Intl.DateTimeFormat('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
  }).format(new Date(d)) + ' WIB'

// Contoh: 11.01.2027 (dipakai di cap)
export const tanggalAngka = (d) =>
  new Intl.DateTimeFormat('id-ID', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Jakarta',
  }).format(new Date(d)).replace(/\//g, '.')