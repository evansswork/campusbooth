// Mengubah error Supabase, RPC, atau API menjadi alasan yang bisa dimengerti pengguna.
import { createClient } from '@/lib/supabase/component';

export const ALASAN = {
  IZIN: 'Kamu tidak punya izin untuk aksi ini.',
  JARINGAN: 'Koneksi bermasalah. Periksa internet lalu coba lagi.',
  LAINNYA:
    'Terjadi kesalahan tak terduga. Coba lagi, dan hubungi panitia jika berulang.',
};

const POLA_JARINGAN =
  /failed to fetch|networkerror|network request failed|load failed|fetch failed/i;
const POLA_IZIN = /permission denied|row-level security/i;
const POLA_JWT = /jwt expired|invalid jwt/i;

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

function buatDetail(err, alasan = '') {
  const teks = ambilTeks(err);
  if (err?.code) return `[${err.code}] ${teks}`;
  if (teks !== alasan) return teks;
  return '';
}

function apakahErrorSesiAtauIzin(err) {
  if (!err || typeof err !== 'object') return false;
  if (String(err.code || '') === '42501') return true;
  const status = Number(err.status ?? err.statusCode);
  if (status === 401 || status === 403) return true;
  return POLA_JWT.test(ambilTeks(err));
}

// Isi state `pesan` untuk PopupGalat.
// `err` boleh berupa objek error, atau string untuk validasi di form.
export function buatGalat(judul, err) {
  if (typeof err === 'string') {
    return { jenis: 'error', judul, alasan: err, detail: '' };
  }

  const alasan = alasanGalat(err);
  return { jenis: 'error', judul, alasan, detail: buatDetail(err, alasan) };
}

// Memeriksa apakah error izin/JWT disebabkan sesi login yang sudah habis.
// Bila tidak ada pengguna aktif, tampilkan PopupGalat "Sesi berakhir".
export async function tampilkanGalat(setPesan, judul, err, supabaseClient = null) {
  if (typeof err !== 'string' && apakahErrorSesiAtauIzin(err)) {
    try {
      const supabase = supabaseClient || createClient();
      const { data, error } = await supabase.auth.getUser();
      if (error || !data?.user) {
        setPesan({
          jenis: 'error',
          judul: 'Sesi berakhir',
          alasan: 'Silakan masuk ulang. Isianmu di halaman ini belum tersimpan.',
          detail: buatDetail(err),
          sesiHabis: true,
        });
        return;
      }
    } catch {
      // Jika pemeriksaan sesi gagal (misalnya jaringan), tetap tampilkan galat asli.
    }
  }

  setPesan(buatGalat(judul, err));
}
