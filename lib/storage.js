// Helper Storage CampusBooth. Nama bucket, batas file, path, dan link file.
// Batas di sini SAMA dengan pengaturan bucket di Supabase (migrasi storage_buckets).
// Validasi di form hanya untuk kenyamanan; penjaga sebenarnya tetap bucket di Supabase.

export const BUCKET = {
  DENAH: 'denah',
  BOOTH_ASSETS: 'booth-assets',
  PROPOSAL: 'proposal',
  BUKTI_BAYAR: 'bukti-bayar',
  BUKTI_REFUND: 'bukti-refund',
  DOKUMEN_ACARA: 'dokumen-acara',
}

const MB = 1024 * 1024

export const BATAS_FILE = {
  [BUCKET.DENAH]: { maks: 10 * MB, tipe: ['image/png', 'image/jpeg'] },
  [BUCKET.BOOTH_ASSETS]: { maks: 1 * MB, tipe: ['image/png', 'image/jpeg'] },
  [BUCKET.PROPOSAL]: { maks: 5 * MB, tipe: ['application/pdf'] },
  [BUCKET.BUKTI_BAYAR]: { maks: 5 * MB, tipe: ['image/png', 'image/jpeg', 'application/pdf'] },
  [BUCKET.BUKTI_REFUND]: { maks: 5 * MB, tipe: ['image/png', 'image/jpeg', 'application/pdf'] },
  [BUCKET.DOKUMEN_ACARA]: { maks: 1 * MB, tipe: ['image/png', 'image/jpeg'] },
}

// Cek file sebelum diunggah. Mengembalikan pesan error (string) atau null kalau aman.
export function cekFile(bucket, file) {
  const batas = BATAS_FILE[bucket]
  if (!batas) return 'Bucket tidak dikenal'
  if (!file) return 'File belum dipilih'
  if (!batas.tipe.includes(file.type)) {
    const nama = batas.tipe.map((t) => t.split('/')[1].toUpperCase()).join(', ')
    return `Format file harus ${nama}`
  }
  if (file.size > batas.maks) return `Ukuran file maksimal ${batas.maks / MB} MB`
  return null
}

// Path file. WAJIB dipakai saat unggah, karena policy Storage dan database
// mengecek folder: folder 1 = event_id, folder 2 = tenant_id (proposal) atau application_id.
// Nama file diberi timestamp supaya unggah ulang tidak menimpa file lama.
const ekstensi = (file) => (file?.type === 'application/pdf' ? 'pdf' : file?.type === 'image/png' ? 'png' : 'jpg')

export const PATH = {
  denah: (eventId, file) => `${eventId}/denah-${Date.now()}.${ekstensi(file)}`,
  proposal: (eventId, tenantId) => `${eventId}/${tenantId}/proposal-${Date.now()}.pdf`,
  buktiBayar: (eventId, applicationId, file) => `${eventId}/${applicationId}/bukti-${Date.now()}.${ekstensi(file)}`,
  buktiRefund: (eventId, applicationId, file) => `${eventId}/${applicationId}/refund-${Date.now()}.${ekstensi(file)}`,
  logoBooth: (eventId, applicationId, file) => `${eventId}/${applicationId}/logo-${Date.now()}.${ekstensi(file)}`,
  ttd: (eventId, file) => `${eventId}/ttd.${ekstensi(file)}`, // upsert: true
  cap: (eventId, file) => `${eventId}/cap.${ekstensi(file)}`, // upsert: true
}

// Lama, tetap ada supaya kode yang sudah memakainya tidak rusak
export function pathFile(eventId, applicationId, namaFile) {
  return `${eventId}/${applicationId}/${namaFile}`
}

// Link SEMENTARA ke file privat (default 60 detik).
// Pakai client sesuai konteks: client user -> policy Storage yang menentukan boleh/tidak.
export async function linkSementara(supabase, bucket, path, detik = 60) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, detik)
  if (error) throw new Error(`Gagal membuat link file: ${error.message}`)
  return data.signedUrl
}

// Link PUBLIK untuk bucket publik (denah, booth-assets).
export function linkPublik(supabase, bucket, path) {
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
}