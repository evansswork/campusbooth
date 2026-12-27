// Mengubah waktu database ke nilai <input type="datetime-local"> dan sebaliknya.
// Isi input selalu dianggap WIB, apa pun zona waktu perangkatnya.

export function keInputWib(nilai) {
  if (!nilai) return '';
  const d = new Date(nilai);
  if (Number.isNaN(d.getTime())) return '';
  // Format sv-SE menghasilkan "2026-12-27 09:00", tinggal ganti spasinya.
  return new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  })
    .format(d)
    .replace(' ', 'T');
}

export function dariInputWib(nilai) {
  if (!nilai) return null;
  return new Date(`${nilai.slice(0, 16)}:00+07:00`).toISOString();
}

// H-1 pukul 23.59 WIB dari tanggal mulai "YYYY-MM-DD", dalam bentuk ISO.
export function akhirHMinSatu(tanggalMulai) {
  const mulai = new Date(`${tanggalMulai}T00:00:00+07:00`).getTime();
  return new Date(mulai - 60 * 1000).toISOString();
}

// Memeriksa jadwal sebelum dikirim. Mengembalikan alasan (string) atau null kalau
// aman. Tanggal berupa "YYYY-MM-DD", periode pendaftaran berupa ISO.
export function cekJadwalAcara({ mulai, selesai, buka, tutup }) {
  if (!mulai || !selesai) return 'Tanggal mulai dan tanggal selesai wajib diisi.';
  if (selesai < mulai) return 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
  if (!buka || !tutup) return 'Waktu buka dan tutup pendaftaran wajib diisi.';
  if (new Date(tutup) <= new Date(buka)) {
    return 'Waktu tutup pendaftaran harus setelah waktu buka pendaftaran.';
  }
  // Boleh tetap buka saat acara berjalan, supaya booth kosong masih bisa diisi.
  if (new Date(tutup) > new Date(`${selesai}T23:59:59+07:00`)) {
    return 'Pendaftaran harus ditutup paling lambat di hari terakhir acara.';
  }
  return null;
}
