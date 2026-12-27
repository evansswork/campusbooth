import DialogKonfirmasi from './DialogKonfirmasi';
import { formatTanggalJam } from './format';

export function lewatTenggatBayar(pengajuan) {
  return Boolean(
    pengajuan.payment_deadline &&
      new Date(pengajuan.payment_deadline) < new Date()
  );
}

// Konfirmasi cancel_reservation, dipakai di dashboard acara dan halaman pembayaran.
export default function DialogBatalReservasi({
  pengajuan,
  lewatTenggat,
  memproses,
  onBatal,
  onKonfirmasi,
}) {
  const kode = pengajuan.booths?.code || '-';

  return (
    <DialogKonfirmasi
      judul={`Batalkan reservasi ${pengajuan.business_name}?`}
      isi={
        <>
          {!lewatTenggat && (
            <p className="font-semibold text-[#F5B7B7]">
              Tenggat pembayaran belum habis. Tenant masih bisa membayar sampai{' '}
              {formatTanggalJam(pengajuan.payment_deadline)}.
            </p>
          )}
          <p>
            Tenant tidak bisa lagi membayar booth {kode}, dan booth{' '}
            {pengajuan.is_reopened_slot
              ? 'menjadi Ditutup karena berasal dari slot yang dibuka ulang'
              : 'kembali Tersedia untuk tenant lain'}
            . Tindakan ini tidak bisa diurungkan.
          </p>
        </>
      }
      labelAlasan="Alasan pembatalan"
      wajibAlasan
      alasanAwal={lewatTenggat ? 'Melewati tenggat pembayaran' : ''}
      labelKonfirmasi="Batalkan reservasi"
      labelBatal="Kembali"
      berbahaya
      memproses={memproses}
      onBatal={onBatal}
      onKonfirmasi={onKonfirmasi}
    />
  );
}
