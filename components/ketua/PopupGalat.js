import { useEffect, useId, useRef } from 'react';
import { useRouter } from 'next/router';

function IsiPopup({ galat, onTutup }) {
  const router = useRouter();
  const idJudul = useId();
  const idAlasan = useId();
  const kotakRef = useRef(null);
  const tombolRef = useRef(null);
  const tutupRef = useRef(onTutup);

  useEffect(() => {
    tutupRef.current = onTutup;
  }, [onTutup]);

  useEffect(() => {
    const fokusSebelumnya = document.activeElement;
    tombolRef.current?.focus();

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        // Hanya pop-up ini yang tertutup, bukan modal di belakangnya
        e.stopImmediatePropagation();
        e.preventDefault();
        tutupRef.current();
        return;
      }
      if (e.key !== 'Tab') return;

      const fokusable = kotakRef.current?.querySelectorAll('summary, button');
      if (!fokusable?.length) return;
      const pertama = fokusable[0];
      const terakhir = fokusable[fokusable.length - 1];
      const diLuar = !kotakRef.current.contains(document.activeElement);
      if (e.shiftKey && (diLuar || document.activeElement === pertama)) {
        e.preventDefault();
        terakhir.focus();
      } else if (!e.shiftKey && (diLuar || document.activeElement === terakhir)) {
        e.preventDefault();
        pertama.focus();
      }
    }

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      fokusSebelumnya?.focus?.();
    };
  }, []);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onTutup();
      }}
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        ref={kotakRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idJudul}
        aria-describedby={idAlasan}
        className="w-full max-w-md max-h-full overflow-y-auto rounded-2xl bg-[#1E1C19] border border-[#472527] p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-start gap-4">
          <div className="shrink-0 w-10 h-10 rounded-xl bg-[#2E1A1B] border border-[#5B2B2D] text-[#F28B8B] flex items-center justify-center">
            <svg
              aria-hidden="true"
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </div>
          <div className="min-w-0 space-y-1.5">
            <h2
              id={idJudul}
              className="text-base font-extrabold text-[#F7F4EF] leading-snug"
            >
              {galat.judul}
            </h2>
            <p
              id={idAlasan}
              className="text-[13px] text-[#D6D0C7] leading-relaxed break-words"
            >
              {galat.alasan}
            </p>
          </div>
        </div>

        {galat.detail && (
          <details className="rounded-xl bg-[#131210] border border-[#2E2B27] px-3.5 py-2.5 text-[11px] text-[#9D968C]">
            <summary className="cursor-pointer font-semibold hover:text-[#E8E3DA]">
              Detail teknis
            </summary>
            <p className="mt-2 font-mono break-words whitespace-pre-wrap">
              {galat.detail}
            </p>
          </details>
        )}

        <div className="flex justify-end gap-2">
          {galat.sesiHabis ? (
            <>
              <button
                type="button"
                onClick={onTutup}
                className="px-4 py-2.5 rounded-xl border border-[#3E3A35] text-[#D6D0C7] text-xs font-bold hover:bg-[#2A2723] transition"
              >
                Tutup
              </button>
              <button
                ref={tombolRef}
                type="button"
                onClick={() =>
                  router.push(
                    `/masuk?next=${encodeURIComponent(router.asPath || '/')}`
                  )
                }
                className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 transition"
              >
                Masuk ulang
              </button>
            </>
          ) : (
            <button
              ref={tombolRef}
              type="button"
              onClick={onTutup}
              className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 transition"
            >
              Tutup
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// `pesan` adalah state halaman. Pop-up hanya muncul untuk jenis 'error';
// pesan sukses tetap ditampilkan halaman sebagai banner.
export default function PopupGalat({ pesan, onTutup }) {
  if (pesan?.jenis !== 'error') return null;
  return <IsiPopup galat={pesan} onTutup={onTutup} />;
}
