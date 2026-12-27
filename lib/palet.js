// Palet warna booth. Database menyimpan `kunci` (kontrak data 9.6), bukan hex.
// Daftar kunci harus sama dengan private.is_booth_color di migrasi booth_color_palette.
export const PALET_BOOTH = [
  { kunci: 'cokelat', label: 'Cokelat kopi', hex: '#8F6D3F' },
  { kunci: 'merah', label: 'Merah bata', hex: '#D94B4B' },
  { kunci: 'oranye', label: 'Oranye senja', hex: '#E86A28' },
  { kunci: 'kuning', label: 'Kuning kunyit', hex: '#DF9F1F' },
  { kunci: 'hijau', label: 'Hijau daun', hex: '#2F945A' },
  { kunci: 'toska', label: 'Toska gelap', hex: '#238380' },
  { kunci: 'biru', label: 'Biru kobalt', hex: '#3366CC' },
  { kunci: 'ungu', label: 'Ungu anggur', hex: '#8656C8' },
  { kunci: 'emas', label: 'Emas champagne', hex: '#C9A97A' },
  { kunci: 'marun', label: 'Marun', hex: '#8B3A3A' },
]

// Hex ikut dikenali untuk data lama yang tersimpan sebelum memakai kunci.
const cari = (warna) => {
  const w = String(warna || '').toLowerCase()
  return PALET_BOOTH.find((p) => p.kunci === w || p.hex.toLowerCase() === w) || PALET_BOOTH[0]
}

export const kunciWarnaBooth = (warna) => cari(warna).kunci
export const hexWarnaBooth = (warna) => cari(warna).hex
