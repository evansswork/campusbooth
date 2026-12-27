// Format tampilan halaman Ketua. Semua tanggal dibaca dalam WIB, apa pun zona
// waktu perangkatnya. `kosong` dipakai bila nilainya kosong atau tidak valid.

const ZONA = 'Asia/Jakarta';

function tampilkan(nilai, kosong, opsi) {
  if (!nilai) return kosong;
  const d = new Date(nilai);
  if (Number.isNaN(d.getTime())) return kosong;
  return d.toLocaleDateString('id-ID', { ...opsi, timeZone: ZONA });
}

export function formatRupiah(nominal) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(nominal) || 0);
}

// Contoh: 13 Mar
export function formatTanggalPendek(nilai, kosong = '-') {
  return tampilkan(nilai, kosong, { day: 'numeric', month: 'short' });
}

// Contoh: 13 Mar 2027
export function formatTanggalLengkap(nilai, kosong = '-') {
  return tampilkan(nilai, kosong, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// Contoh: 13 Mar, 08.00 WIB
export function formatTanggalJam(nilai, kosong = '-') {
  const tanggal = formatTanggalPendek(nilai, null);
  if (!tanggal) return kosong;
  const jam = new Date(nilai).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: ZONA,
  });
  return `${tanggal}, ${jam.replace(':', '.')} WIB`;
}

// Contoh: 13–14 Mar 2027 atau 28 Feb – 1 Mar 2027
export function formatRentangTanggal(mulai, selesai, kosong = '-') {
  const akhir = formatTanggalLengkap(selesai || mulai, null);
  const awal = formatTanggalLengkap(mulai, null);
  if (!awal || !akhir) return kosong;
  if (awal === akhir) return akhir;

  const [hariAwal, ...bulanAwal] = awal.split(' ');
  const [, ...bulanAkhir] = akhir.split(' ');
  if (bulanAwal.join(' ') === bulanAkhir.join(' ')) {
    return `${hariAwal}–${akhir}`;
  }
  // Tahun hanya diulang bila acaranya melewati pergantian tahun.
  const tahunSama = bulanAwal[1] === bulanAkhir[1];
  return `${tahunSama ? formatTanggalPendek(mulai) : awal} – ${akhir}`;
}
