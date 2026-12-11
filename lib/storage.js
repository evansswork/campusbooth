// Helper Storage CampusBooth. Nama bucket, batas file, path, dan link file.
// Batas di sini SAMA dengan pengaturan bucket di Supabase (migrasi storage_buckets).
// Validasi di form hanya untuk kenyamanan; penjaga sebenarnya tetap bucket di Supabase.

export const BUCKET = {
  DENAH: 'denah',
  BOOTH_ASSETS: 'booth-assets',
  PROPOSAL: 'proposal',
  BUKTI_BAYAR: 'bukti-bayar',
  BUKTI_REFUND: 'bukti-refund',
}

const MB = 1024 * 1024

export const BATAS_FILE = {
  [BUCKET.DENAH]: { maks: 10 * MB, tipe: ['image/png', 'image/jpeg'] },
  [BUCKET.BOOTH_ASSETS]: { maks: 1 * MB, tipe: ['image/png', 'image/jpeg'] },
  [BUCKET.PROPOSAL]: { maks: 5 * MB, tipe: ['application/pdf'] },
  [BUCKET.BUKTI_BAYAR]: { maks: 5 * MB, tipe: ['image/png', 'image/jpeg', 'application/pdf'] },
  [BUCKET.BUKTI_REFUND]: { maks: 5 * MB, tipe: ['image/png', 'image/jpeg', 'application/pdf'] },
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

// Path file privat: {event_id}/{application_id}/{nama-file}
// Policy Storage membaca dua folder pertama untuk menentukan siapa boleh akses.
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
