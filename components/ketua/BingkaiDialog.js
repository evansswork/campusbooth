import { useEffect, useRef } from 'react';

const BISA_FOKUS =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled])';

// Latar + perilaku dialog: fokus masuk dan kembali ke tombol pemicu, Tab tidak
// keluar, Escape dan klik latar menutup. Tampilannya tetap dari halaman.
// `terkunci` mencegah dialog tertutup selagi aksi diproses.
export default function BingkaiDialog({
  idJudul,
  onTutup,
  terkunci = false,
  className,
  children,
}) {
  const akarRef = useRef(null);
  const tekanDiLatarRef = useRef(false);
  const terbaruRef = useRef({ onTutup, terkunci });

  useEffect(() => {
    terbaruRef.current = { onTutup, terkunci };
  }, [onTutup, terkunci]);

  useEffect(() => {
    const akar = akarRef.current;
    const pemicu = document.activeElement;
    (akar.querySelector('[data-fokus-awal]') || akar).focus();

    function handleKeyDown(e) {
      // Dialog lain (misalnya PopupGalat) sedang aktif di atas dialog ini.
      const dialogAktif = document.activeElement?.closest('[role="dialog"]');
      if (dialogAktif && dialogAktif !== akar) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (!terbaruRef.current.terkunci) terbaruRef.current.onTutup();
        return;
      }
      if (e.key !== 'Tab') return;

      const fokusable = [...akar.querySelectorAll(BISA_FOKUS)].filter(
        (el) => el.offsetParent !== null
      );
      if (fokusable.length === 0) {
        e.preventDefault();
        return;
      }
      const pertama = fokusable[0];
      const terakhir = fokusable[fokusable.length - 1];
      const aktif = document.activeElement;
      const diLuar = !akar.contains(aktif);

      if (e.shiftKey && (diLuar || aktif === akar || aktif === pertama)) {
        e.preventDefault();
        terakhir.focus();
      } else if (!e.shiftKey && (diLuar || aktif === terakhir)) {
        e.preventDefault();
        pertama.focus();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      pemicu?.focus?.();
    };
  }, []);

  return (
    <div
      ref={akarRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={idJudul}
      tabIndex={-1}
      // Klik harus dimulai di latar, supaya menyeret pilihan teks keluar dari
      // kotak isian tidak ikut menutup dialog.
      onPointerDown={(e) => {
        tekanDiLatarRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const diLatar = e.target === e.currentTarget && tekanDiLatarRef.current;
        if (diLatar && !terkunci) onTutup();
      }}
      className={`${className} outline-none`}
    >
      {children}
    </div>
  );
}
