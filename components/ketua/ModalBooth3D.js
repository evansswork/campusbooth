import { Component, useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import PratinjauBooth, {
  inisialNama,
  templateBooth,
  warnaBooth,
} from './PratinjauBooth';

const SceneBooth3D = dynamic(() => import('./SceneBooth3D'), {
  ssr: false,
  loading: ({ error }) => {
    // Berkas scene gagal diunduh: serahkan ke PenjagaScene
    if (error) throw error;
    return (
      <p className="h-full flex items-center justify-center text-xs text-[#8C857B]">
        Memuat pratinjau 3D...
      </p>
    );
  },
});

const PILIHAN_TAMPILAN = [
  { id: '3d', label: '3D' },
  { id: 'depan', label: 'Depan' },
  { id: 'atas', label: 'Atas' },
];

const ZOOM_MIN = 65;
const ZOOM_MAKS = 165;
const LANGKAH_ZOOM = 15;

function webglTersedia() {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

class PenjagaScene extends Component {
  state = { gagal: false };

  static getDerivedStateFromError() {
    return { gagal: true };
  }

  componentDidCatch(err) {
    console.error('[ModalBooth3D] Scene 3D gagal, memakai gambar cadangan:', err);
    this.props.onGagal();
  }

  render() {
    return this.state.gagal ? null : this.props.children;
  }
}

function LogoKecil({ url, nama }) {
  const [gagal, setGagal] = useState(false);
  if (!url) return <strong>belum ada</strong>;
  if (gagal) return <strong>gagal dimuat</strong>;
  return (
    <img
      src={url}
      alt={`Logo ${nama}`}
      onError={() => setGagal(true)}
      className="w-5 h-5 rounded object-cover border border-[#3A3630]"
    />
  );
}

function IsiModal({ item, onClose, onPilihReset, bolehReset }) {
  const [bisa3D, setBisa3D] = useState(webglTersedia);
  const [mode, setMode] = useState('3d');
  const [persen, setPersen] = useState(100);
  const [perintah, setPerintah] = useState(null);

  useEffect(() => {
    function tutupDenganEscape(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', tutupDenganEscape);
    return () => window.removeEventListener('keydown', tutupDenganEscape);
  }, [onClose]);

  const pakaiCadangan = useCallback(() => setBisa3D(false), []);
  // Sudut bebas hasil seretan termasuk tampilan 3D
  const tandaiDiputar = useCallback(() => setMode('3d'), []);

  const namaUsaha = item.business_name || 'Tenant';
  const kodeBooth = item.booth_code || '-';
  const teksPapan = item.signboard_text || item.business_name || '';
  const template = templateBooth(item.template);
  // Booth yang belum dikustomisasi tampil dengan warna bawaan, sama seperti di sisi tenant
  const warna = warnaBooth(item.has_customization === false ? null : item.color);
  const inisial = inisialNama(item.business_name || item.signboard_text);

  const kelasTombolZoom =
    'w-7 h-7 rounded-lg hover:bg-[#2A2823] font-bold disabled:opacity-40';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Pratinjau booth ${kodeBooth} ${namaUsaha}`}
        className="w-full max-w-2xl max-h-full overflow-y-auto rounded-2xl bg-[#1A1917] border border-[#34302A] shadow-2xl flex flex-col"
      >
        {/* Header Modal */}
        <div className="px-4 sm:px-6 py-4 border-b border-[#2A2824] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-[#F7F4EF] truncate">
              {namaUsaha}
            </h2>
            <p className="text-[11px] text-[#8C857B] mt-0.5">
              {bisa3D
                ? 'Seret untuk memutar · Scroll atau tombol untuk zoom'
                : 'Pratinjau 3D tidak tersedia di perangkat ini. Menampilkan gambar sederhana.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau"
            className="shrink-0 w-8 h-8 rounded-xl bg-[#242220] border border-[#34312E] text-[#B8B1A6] hover:text-white flex items-center justify-center text-sm font-bold"
          >
            ✕
          </button>
        </div>

        {/* Kontrol sudut pandang & zoom */}
        {bisa3D && (
          <div className="px-4 sm:px-6 pt-4 bg-[#131312] flex flex-wrap items-center justify-between gap-2 text-xs text-[#E6E1D8]">
            <div className="flex items-center gap-1 rounded-xl bg-[#1C1B18] border border-[#2F2C27] p-1">
              {PILIHAN_TAMPILAN.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={mode === p.id}
                  onClick={() => {
                    setMode(p.id);
                    setPerintah({ tampilan: p.id });
                  }}
                  className={`px-3 h-7 rounded-lg font-semibold transition ${
                    mode === p.id
                      ? 'bg-[#E5D5BC] text-[#171614]'
                      : 'text-[#9D968C] hover:text-[#F3EFEA]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-[#1C1B18] border border-[#2F2C27] p-1">
              <button
                type="button"
                onClick={() => setPerintah({ zoom: -LANGKAH_ZOOM })}
                disabled={persen <= ZOOM_MIN}
                aria-label="Perkecil"
                className={kelasTombolZoom}
              >
                −
              </button>
              <span className="w-10 text-center text-[11px] text-[#9D968C]">
                {persen}%
              </span>
              <button
                type="button"
                onClick={() => setPerintah({ zoom: LANGKAH_ZOOM })}
                disabled={persen >= ZOOM_MAKS}
                aria-label="Perbesar"
                className={kelasTombolZoom}
              >
                +
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('3d');
                  setPerintah({ reset: true });
                }}
                className="px-2 h-7 rounded-lg hover:bg-[#2A2823] text-[11px] font-semibold text-[#C9A97A]"
              >
                Reset sudut
              </button>
            </div>
          </div>
        )}

        {/* Area pratinjau */}
        <div className="relative w-full h-[270px] sm:h-[360px] shrink-0 bg-gradient-to-b from-[#131312] via-[#1F1D1A] to-[#151412] overflow-hidden">
          <span className="absolute top-3 left-4 sm:left-6 z-10 px-2.5 py-0.5 rounded-full bg-[#272420] border border-[#3D3830] text-[11px] font-extrabold text-[#E5D5BC] pointer-events-none">
            {kodeBooth}
          </span>

          {bisa3D ? (
            <PenjagaScene onGagal={pakaiCadangan}>
              <SceneBooth3D
                template={template}
                warna={warna}
                teks={teksPapan}
                logo={item.logo_url || null}
                inisial={inisial}
                perintah={perintah}
                onZoom={setPersen}
                onPutar={tandaiDiputar}
                onGagal={pakaiCadangan}
              />
            </PenjagaScene>
          ) : (
            <div className="w-full h-full p-6">
              <PratinjauBooth
                template={template}
                warna={warna}
                teks={teksPapan}
                inisial={inisial}
              />
            </div>
          )}
        </div>

        {/* Info ringkas settingan tenant */}
        <div className="px-4 sm:px-6 py-3 bg-[#181715] border-t border-[#2D2A26] flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-[#D6D0C7]">
          <span>
            Template: <strong className="capitalize">{template}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            Warna:
            <span
              className="w-3 h-3 rounded-full border border-white/20 inline-block"
              style={{ backgroundColor: warna }}
            />
          </span>
          <span className="min-w-0 break-words">
            Papan:{' '}
            <strong>
              {teksPapan ? <>&ldquo;{teksPapan}&rdquo;</> : 'belum diisi'}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            Logo:
            <LogoKecil url={item.logo_url} nama={namaUsaha} />
          </span>
        </div>

        {/* Footer Aksi */}
        <div className="px-4 sm:px-6 py-4 bg-[#161513] border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-3">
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

export default function ModalBooth3D({ item, ...lainnya }) {
  if (!item) return null;
  return <IsiModal item={item} {...lainnya} />;
}
