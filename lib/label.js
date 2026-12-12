// Label status dalam Bahasa Indonesia + warna badge sesuai Figma 01 · Design System.
// Varian warna: 'tersedia' | 'dipesan' | 'terisi' | 'danger' | 'info' | 'gold'

export const STATUS_PENGAJUAN = {
  submitted: { label: 'Menunggu Review', warna: 'info' },
  rejected: { label: 'Ditolak', warna: 'danger' },
  withdrawn: { label: 'Ditarik', warna: 'terisi' },
  awaiting_payment: { label: 'Menunggu Pembayaran', warna: 'dipesan' },
  payment_review: { label: 'Pembayaran Sedang Diverifikasi', warna: 'info', pendek: 'Sedang Diverifikasi' },
  confirmed: { label: 'Reservasi Terkonfirmasi', warna: 'tersedia', pendek: 'Terkonfirmasi' },
  cancelled: { label: 'Dibatalkan', warna: 'terisi' },
  resigned: { label: 'Mengundurkan Diri', warna: 'terisi' },
  awaiting_refund: { label: 'Menunggu Refund', warna: 'dipesan' },
  refunded: { label: 'Refund Selesai', warna: 'tersedia' },
}

export const STATUS_ACARA = {
  draft: { label: 'Draf', warna: 'terisi' },
  published: { label: 'Terbit', warna: 'tersedia' },
  finished: { label: 'Selesai', warna: 'info' },
  cancelled: { label: 'Dibatalkan', warna: 'danger' },
}

export const STATUS_BOOTH = {
  available: { label: 'Tersedia', warna: 'tersedia' },
  booked: { label: 'Dipesan', warna: 'dipesan' },
  filled: { label: 'Terisi', warna: 'terisi' },
  closed: { label: 'Ditutup', warna: 'terisi' },
}

export const STATUS_BUKTI = {
  pending: { label: 'Diperiksa', warna: 'info' },
  accepted: { label: 'Diterima', warna: 'tersedia' },
  rejected: { label: 'Ditolak', warna: 'danger' },
}

export const FASILITAS = {
  listrik: 'Listrik',
  'listrik 900 w': 'Listrik 900 W',
  meja: 'Meja',
  kursi: 'Kursi',
  '2 kursi': '2 kursi',
  dekat_panggung: 'Dekat panggung',
  air: 'Air',
  tenda: 'Tenda',
}

export const labelFasilitas = (f) => {
  const k = String(f || '').toLowerCase()
  if (FASILITAS[k]) return FASILITAS[k]
  const s = String(f || '').replace(/_/g, ' ')
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''
}

export const PESAN_ERROR_MASUK = {
  tautan_kedaluwarsa: 'Tautan sudah kedaluwarsa atau sudah pernah dipakai. Silakan minta tautan baru.',
  tautan_tidak_valid: 'Tautan tidak valid. Pastikan kamu membuka tautan terbaru dari email.',
}

export const linkWa = (nomor, pesan = '') => {
  const bersih = String(nomor || '').replace(/\D/g, '').replace(/^0/, '').replace(/^62/, '')
  const base = `https://wa.me/62${bersih}`
  return pesan ? `${base}?text=${encodeURIComponent(pesan)}` : base
}

export function inisialNama(nama, email = '') {
  const sumber = String(nama || email || 'CB').trim()
  const bagian = sumber.split(/\s+/).filter(Boolean)
  if (bagian.length >= 2) return (bagian[0][0] + bagian[1][0]).toUpperCase()
  return sumber.slice(0, 2).toUpperCase()
}
