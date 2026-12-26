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
  return new Date(`${nilai.slice(0, 16)}:00+07:00`).toISOString();
}
