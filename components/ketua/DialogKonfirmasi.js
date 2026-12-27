import { useId, useRef, useState } from 'react';
import BingkaiDialog from './BingkaiDialog';

// Pasang hanya saat dibutuhkan ({dialog && <DialogKonfirmasi ... />}) supaya isian
// alasan selalu mulai dari `alasanAwal`. Isian alasan muncul bila `labelAlasan` diisi.
// Galat ditampilkan halaman lewat PopupGalat, dan dialog tetap terbuka.
export default function DialogKonfirmasi({
  judul,
  isi,
  labelKonfirmasi = 'Ya, lanjutkan',
  labelBatal = 'Batal',
  berbahaya = false,
  memproses = false,
  labelAlasan,
  wajibAlasan = false,
  alasanAwal = '',
  onBatal,
  onKonfirmasi,
}) {
  const idJudul = useId();
  const idAlasan = useId();
  const [alasan, setAlasan] = useState(alasanAwal);
  const alasanKosong = Boolean(labelAlasan) && wajibAlasan && !alasan.trim();

  // `memproses` baru mengunci tombol setelah render berikutnya, jadi klik kedua
  // yang sangat cepat ditahan di sini.
  const sedangJalanRef = useRef(false);
  async function handleKonfirmasi() {
    if (sedangJalanRef.current) return;
    sedangJalanRef.current = true;
    try {
      await onKonfirmasi(alasan.trim());
    } finally {
      sedangJalanRef.current = false;
    }
  }

  return (
    <BingkaiDialog
      idJudul={idJudul}
      onTutup={onBatal}
      terkunci={memproses}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-md max-h-full overflow-y-auto rounded-2xl border border-[#2C2A27] bg-[#1B1A18] p-6 shadow-2xl">
        <h2 id={idJudul} className="text-lg font-bold text-[#F4EFE6]">
          {judul}
        </h2>
        <div className="mt-2 space-y-2 text-sm leading-relaxed text-[#BDB7AC]">
          {isi}
        </div>

        {labelAlasan && (
          <div className="mt-4">
            <label
              htmlFor={idAlasan}
              className="mb-1.5 block text-xs font-medium text-[#BDB7AC]"
            >
              {labelAlasan}
              {wajibAlasan ? ' (wajib)' : ''}
            </label>
            <textarea
              id={idAlasan}
              rows={3}
              required={wajibAlasan}
              value={alasan}
              disabled={memproses}
              onChange={(e) => setAlasan(e.target.value)}
              className="w-full rounded-xl border border-[#34322E] bg-[#111110] px-3 py-2 text-sm text-[#F2EEE6] focus:border-[#EFE5D1] focus:outline-none"
            />
          </div>
        )}

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            data-fokus-awal
            disabled={memproses}
            onClick={onBatal}
            className="rounded-xl border border-[#2C2A27] bg-[#2A2825] px-4 py-2.5 text-sm font-medium text-[#F2EEE6] hover:bg-[#383530] disabled:opacity-50 transition"
          >
            {labelBatal}
          </button>
          <button
            type="button"
            disabled={memproses || alasanKosong}
            onClick={handleKonfirmasi}
            className={`rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 transition ${
              berbahaya
                ? 'bg-[#8B2E2E] text-white hover:bg-[#A03636]'
                : 'bg-[#EFE5D1] text-[#171614] hover:bg-[#E5D7BC]'
            }`}
          >
            {memproses ? 'Memproses...' : labelKonfirmasi}
          </button>
        </div>
      </div>
    </BingkaiDialog>
  );
}
