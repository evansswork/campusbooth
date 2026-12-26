// Mengubah error Supabase, RPC, atau API menjadi alasan yang bisa dimengerti pengguna.

export const ALASAN = {
  IZIN: 'Kamu tidak punya izin untuk aksi ini.',
  JARINGAN: 'Koneksi bermasalah. Periksa internet lalu coba lagi.',
  LAINNYA:
    'Terjadi kesalahan tak terduga. Coba lagi, dan hubungi panitia jika berulang.',
};

const POLA_JARINGAN =
  /failed to fetch|networkerror|network request failed|load failed|fetch failed/i;
const POLA_IZIN = /permission denied|row-level security/i;

// Pesan bawaan Postgres/PostgREST/Storage/JavaScript selalu berbahasa Inggris.
const POLA_INGGRIS =
  /\b(the|is|are|was|not|does|could|cannot|must|invalid|violates|duplicate|unexpected|missing|failed|error|expired|denied|allowed|undefined|null value|timeout|too many|too large|unauthorized|forbidden)\b/i;

// Penanda pesan yang kita tulis sendiri (raise exception di SQL, API route, cekFile).
const POLA_INDONESIA =
  /\b(tidak|bukan|belum|sudah|telah|hanya|harus|wajib|gagal|silakan|dapat|bisa|boleh|untuk|dengan|dan|atau|yang|ini|oleh|sebelum|setelah|masih|maksimal|minimal|acara|booth|pengajuan|panitia|tenant|akun|kode|alasan)\b/i;

function ambilTeks(err) {
  if (typeof err === 'string') return err.trim();
  return String(err?.message || '').trim();
}

export function alasanGalat(err) {
  const teks = ambilTeks(err);

  if (POLA_JARINGAN.test(teks)) return ALASAN.JARINGAN;
  if (POLA_IZIN.test(teks)) return ALASAN.IZIN;

  // RPC kita juga memakai kode 42501 untuk pesan berbahasa Indonesia, jadi isi
  // pesannya diperiksa dulu sebelum jatuh ke kalimat izin yang umum.
  if (teks && POLA_INDONESIA.test(teks) && !POLA_INGGRIS.test(teks)) return teks;

  if (err?.code === '42501') return ALASAN.IZIN;
  return ALASAN.LAINNYA;
}

// Isi state `pesan` untuk PopupGalat.
// `err` boleh berupa objek error, atau string untuk validasi di form.
export function buatGalat(judul, err) {
  if (typeof err === 'string') {
    return { jenis: 'error', judul, alasan: err, detail: '' };
  }

  const teks = ambilTeks(err);
  const alasan = alasanGalat(err);
  let detail = '';
  if (err?.code) detail = `[${err.code}] ${teks}`;
  else if (teks !== alasan) detail = teks;

  return { jenis: 'error', judul, alasan, detail };
}
