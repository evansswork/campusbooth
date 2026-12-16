import { useState } from 'react';

export default function ModalBooth3D({
  item,
  onClose,
  onPilihReset,
  bolehReset,
}) {
  // Sudut rotasi kamera 3D (derajat) & zoom
  const [rotasiX, setRotasiX] = useState(-22);
  const [rotasiY, setRotasiY] = useState(-36);
  const [zoom, setZoom] = useState(1);
  const [sedangDrag, setSedangDrag] = useState(false);

  if (!item) return null;

  const warnaAtap = item.color || '#C9A97A';
  const template = item.template || 'tenda';
  const teksPapan = (
    item.signboard_text ||
    item.business_name ||
    'BOOTH'
  ).toUpperCase();

  function mulaiPutar(e) {
    setSedangDrag(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const awalRotX = rotasiX;
    const awalRotY = rotasiY;

    function onMove(ev) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      setRotasiY(awalRotY + dx * 0.65);
      // Batasi sudut vertikal agar tetap nyaman dilihat dari atas sampai sejajar mata
      const nextX = Math.max(-75, Math.min(10, awalRotX - dy * 0.45));
      setRotasiX(nextX);
    }

    function onUp() {
      setSedangDrag(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function handleWheel(e) {
    e.preventDefault();
    setZoom((z) => {
      const delta = e.deltaY > 0 ? -0.1 : 0.1;
      return Number(Math.max(0.65, Math.min(1.65, z + delta)).toFixed(2));
    });
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#1A1917] border border-[#34302A] overflow-hidden shadow-2xl flex flex-col">
        {/* Header Modal */}
        <div className="px-6 py-4 border-b border-[#2A2824] flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#272420] border border-[#3D3830] text-[11px] font-extrabold text-[#E5D5BC]">
                {item.booth_code}
              </span>
              <h2 className="text-base font-extrabold text-[#F7F4EF]">
                {item.business_name}
              </h2>
            </div>
            <p className="text-[11px] text-[#8C857B] mt-0.5">
              Seret untuk memutar 360° · Scroll atau gunakan tombol untuk zoom
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-[#242220] border border-[#34312E] text-[#B8B1A6] hover:text-white flex items-center justify-center text-sm font-bold"
          >
            ✕
          </button>
        </div>

        {/* Kanvas 3D Interaktif Murni (Tanpa Library Eksternal) */}
        <div
          onPointerDown={mulaiPutar}
          onWheel={handleWheel}
          style={{ perspective: '950px' }}
          className={`relative w-full h-[370px] bg-[#131312] flex items-center justify-center overflow-hidden select-none ${
            sedangDrag ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {/* Grid lantai halus */}
          <div
            style={{
              backgroundImage:
                'radial-gradient(circle, rgba(229,213,188,0.12) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
            className="absolute inset-0 pointer-events-none opacity-40"
          />

          {/* Kontrol Zoom & Reset Sudut Kamera di pojok kanan atas */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-3 right-3 z-20 flex items-center gap-1 rounded-xl bg-[#1C1B18]/90 border border-[#2F2C27] p-1 text-xs text-[#E6E1D8]"
          >
            <button
              type="button"
              onClick={() =>
                setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))
              }
              className="w-7 h-7 rounded-lg hover:bg-[#2A2823] font-bold"
              title="Perkecil"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => {
                setRotasiX(-22);
                setRotasiY(-36);
                setZoom(1);
              }}
              className="px-2 h-7 rounded-lg hover:bg-[#2A2823] text-[11px] font-semibold text-[#C9A97A]"
              title="Reset sudut pandang"
            >
              Reset sudut
            </button>
            <button
              type="button"
              onClick={() =>
                setZoom((z) => Math.min(1.65, Number((z + 0.15).toFixed(2))))
              }
              className="w-7 h-7 rounded-lg hover:bg-[#2A2823] font-bold"
              title="Perbesar"
            >
              +
            </button>
          </div>

          {/* OBJEK BOOTH 3D (CSS preserve-3d) */}
          <div
            style={{
              transformStyle: 'preserve-3d',
              transform: `scale(${zoom}) rotateX(${rotasiX}deg) rotateY(${rotasiY}deg) translateY(35px)`,
              transition: sedangDrag ? 'none' : 'transform 0.12s ease-out',
            }}
            className="relative w-40 h-32"
          >
            {/* Lantai / Alas Booth */}
            <div
              style={{
                width: '176px',
                height: '176px',
                left: '-8px',
                top: '44px',
                backgroundColor: '#2B2823',
                border: '2px solid #453F36',
                boxShadow: '0 22px 45px rgba(0,0,0,0.75)',
                transform: 'rotateX(90deg) translateZ(-84px)',
              }}
              className="absolute rounded-md"
            />

            {/* DINDING DEPAN (Menghadap +Z) */}
            <div
              style={{
                width: '160px',
                height: '124px',
                backgroundColor: '#E5DFD5',
                border: '2px solid #2C2926',
                transform: 'translateZ(80px)',
              }}
              className="absolute inset-0 flex flex-col justify-between items-center"
            >
              {/* Papan Nama Tenant */}
              <div className="w-[144px] mt-2 py-1 px-2 rounded bg-[#181715] border border-[#463F35] text-center shadow">
                <p className="text-[10px] font-extrabold tracking-wide text-[#F7F4EF] truncate">
                  {teksPapan}
                </p>
              </div>

              {/* Area Bukaan & Meja Konter Depan */}
              <div className="w-full px-3 pb-0 flex flex-col items-center">
                {item.logo_url && (
                  <img
                    src={item.logo_url}
                    alt="Logo"
                    className="w-8 h-8 mb-1.5 rounded object-cover bg-[#181715] border border-[#2C2926]"
                  />
                )}
                <div className="w-full h-11 bg-[#D2C9BC] border-t-2 border-x-2 border-[#2C2926] flex items-center justify-center">
                  <span className="text-[9px] font-bold uppercase tracking-widest text-[#5A5349]">
                    {item.booth_code}
                  </span>
                </div>
              </div>
            </div>

            {/* DINDING BELAKANG (Menghadap -Z) */}
            <div
              style={{
                width: '160px',
                height: '124px',
                backgroundColor: '#CFC7BA',
                border: '2px solid #2C2926',
                transform: 'rotateY(180deg) translateZ(80px)',
              }}
              className="absolute inset-0 flex items-center justify-center"
            >
              <span className="text-xs font-extrabold text-[#7D756A]">
                {item.booth_code}
              </span>
            </div>

            {/* DINDING KANAN (Menghadap +X) */}
            <div
              style={{
                width: '160px',
                height: '124px',
                backgroundColor: '#D8D0C3',
                border: '2px solid #2C2926',
                transform: 'rotateY(90deg) translateZ(80px)',
              }}
              className="absolute inset-0"
            />

            {/* DINDING KIRI (Menghadap -X) */}
            <div
              style={{
                width: '160px',
                height: '124px',
                backgroundColor: '#DFD8CC',
                border: '2px solid #2C2926',
                transform: 'rotateY(-90deg) translateZ(80px)',
              }}
              className="absolute inset-0"
            />

            {/* Roda Hiasan Khusus Template Gerobak */}
            {template === 'gerobak' && (
              <>
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    bottom: '-12px',
                    left: '14px',
                    transform: 'translateZ(84px)',
                  }}
                  className="absolute rounded-full bg-[#1C1B18] border-4 border-[#5C5449]"
                />
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    bottom: '-12px',
                    right: '14px',
                    transform: 'translateZ(84px)',
                  }}
                  className="absolute rounded-full bg-[#1C1B18] border-4 border-[#5C5449]"
                />
              </>
            )}

            {/* ATAP BOOTH SESUAI TEMPLATE TENANT */}
            {template === 'meja' ? (
              /* Atap Datar (gaya A2) */
              <div
                style={{
                  width: '172px',
                  height: '172px',
                  left: '-6px',
                  top: '-86px',
                  backgroundColor: warnaAtap,
                  border: '2px solid #2C2926',
                  transform: 'rotateX(90deg) translateZ(2px)',
                }}
                className="absolute rounded-sm shadow-md"
              />
            ) : template === 'gerobak' ? (
              /* Atap Kanopi Gerobak */
              <div
                style={{
                  width: '180px',
                  height: '180px',
                  left: '-10px',
                  top: '-96px',
                  backgroundColor: warnaAtap,
                  border: '2px solid #2C2926',
                  transform: 'rotateX(90deg) translateZ(8px)',
                }}
                className="absolute rounded-md shadow-md"
              />
            ) : (
              /* Atap Limas / Piramida 4 Sisi Tertutup Utuh (Bertemu di 1 titik puncak) */
              <div
                style={{
                  transformStyle: 'preserve-3d',
                  transform: 'translateY(-1px)',
                }}
                className="relative w-40 h-0"
              >
                {/* Tutup plafon atap */}
                <div
                  style={{
                    width: '168px',
                    height: '168px',
                    left: '-4px',
                    top: '-84px',
                    backgroundColor: warnaAtap,
                    border: '2px solid #2C2926',
                    transform: 'rotateX(90deg)',
                  }}
                  className="absolute"
                />
                {/* Sisi Limas Depan */}
                <div
                  style={{
                    width: '168px',
                    height: '116px',
                    left: '-4px',
                    top: '-116px',
                    backgroundColor: warnaAtap,
                    clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)',
                    transformOrigin: '50% 100%',
                    transform: 'translateZ(84px) rotateX(46.4deg)',
                    filter: 'brightness(1.06)',
                  }}
                  className="absolute"
                />
                {/* Sisi Limas Belakang */}
                <div
                  style={{
                    width: '168px',
                    height: '116px',
                    left: '-4px',
                    top: '-116px',
                    backgroundColor: warnaAtap,
                    clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)',
                    transformOrigin: '50% 100%',
                    transform: 'rotateY(180deg) translateZ(84px) rotateX(46.4deg)',
                    filter: 'brightness(0.84)',
                  }}
                  className="absolute"
                />
                {/* Sisi Limas Kanan */}
                <div
                  style={{
                    width: '168px',
                    height: '116px',
                    left: '-4px',
                    top: '-116px',
                    backgroundColor: warnaAtap,
                    clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)',
                    transformOrigin: '50% 100%',
                    transform: 'rotateY(90deg) translateZ(84px) rotateX(46.4deg)',
                    filter: 'brightness(0.92)',
                  }}
                  className="absolute"
                />
                {/* Sisi Limas Kiri */}
                <div
                  style={{
                    width: '168px',
                    height: '116px',
                    left: '-4px',
                    top: '-116px',
                    backgroundColor: warnaAtap,
                    clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)',
                    transformOrigin: '50% 100%',
                    transform: 'rotateY(-90deg) translateZ(84px) rotateX(46.4deg)',
                    filter: 'brightness(1)',
                  }}
                  className="absolute"
                />
              </div>
            )}
          </div>

          {/* Info ringkas settingan tenant di pojok bawah kanvas */}
          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#181715]/90 border border-[#2D2A26] text-[11px] pointer-events-none">
            <div className="flex items-center gap-3 text-[#D6D0C7]">
              <span>
                Template:{' '}
                <strong className="capitalize">
                  {item.template || 'tenda'}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                Warna:
                <span
                  className="w-3 h-3 rounded-full border border-white/20 inline-block"
                  style={{ backgroundColor: item.color || '#C9A97A' }}
                />
              </span>
              <span>
                Papan:{' '}
                <strong>
                  &ldquo;{item.signboard_text || item.business_name}&rdquo;
                </strong>
              </span>
            </div>

            {item.logo_url && (
              <div className="flex items-center gap-1.5 text-[#A89F91]">
                <span>Logo:</span>
                <img
                  src={item.logo_url}
                  alt="Logo"
                  className="w-5 h-5 rounded object-cover border border-[#3A3630]"
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer Aksi */}
        <div className="px-6 py-4 bg-[#161513] border-t border-[#2A2824] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#242220] border border-[#34312E] text-xs font-semibold text-[#E8E3DA] hover:bg-[#2E2B28] transition"
          >
            Tutup pratinjau
          </button>

          {bolehReset && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onPilihReset(item);
              }}
              className="px-4 py-2 rounded-xl bg-[#2E1A1B] border border-[#5B2B2D] text-xs font-bold text-[#F28B8B] hover:bg-[#3A2022] transition"
            >
              Reset ke bawaan
            </button>
          )}
        </div>
      </div>
    </div>
  );
}