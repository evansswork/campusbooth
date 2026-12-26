// Bantuan data tampilan booth dan gambar cadangan 2D. Gambar ini hanya dipakai
// bila scene 3D (SceneBooth3D.js) tidak bisa berjalan di perangkat pengguna.

const TEMPLATE_VALID = ['tenda', 'meja', 'gerobak'];
const WARNA_BAWAAN = '#8F6D3F';

export function warnaBooth(color) {
  return color && color !== 'default' ? color : WARNA_BAWAAN;
}

export function templateBooth(template) {
  const t = String(template || '').toLowerCase();
  return TEMPLATE_VALID.includes(t) ? t : 'tenda';
}

export function inisialNama(nama) {
  return (
    String(nama || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((k) => k[0])
      .join('')
      .toUpperCase() || 'CB'
  );
}

function Papan({ teks, warna, x, y, lebar }) {
  return (
    <>
      <rect x={x} y={y} width={lebar} height="30" rx="3" fill="#1F1A14" stroke={warna} strokeWidth="2" />
      <text
        x={x + lebar / 2}
        y={y + 15}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={Math.min(14, (lebar - 14) / (teks.length * 0.72))}
        fontWeight="800"
        fill="#F7F4EF"
      >
        {teks}
      </text>
    </>
  );
}

function Lencana({ inisial, warna, x, y }) {
  return (
    <>
      <circle cx={x} cy={y} r="16" fill={warna} stroke="#1F1A14" strokeWidth="2" />
      <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="800" fill="#FFFFFF">
        {inisial}
      </text>
    </>
  );
}

export default function PratinjauBooth({ template, warna, teks, inisial }) {
  const papan = String(teks || '').trim().toUpperCase() || 'NAMA USAHA';
  const bentuk = templateBooth(template);

  return (
    <svg
      viewBox="0 0 320 230"
      role="img"
      aria-label={`Gambar booth ${bentuk} tampak depan`}
      className="w-full h-full"
    >
      <ellipse cx="160" cy="208" rx="135" ry="10" fill="#0A0A09" opacity="0.7" />

      {bentuk === 'tenda' && (
        <>
          <rect x="52" y="78" width="5" height="130" fill="#C9C4BA" />
          <rect x="263" y="78" width="5" height="130" fill="#C9C4BA" />
          <polygon points="38,78 160,22 282,78" fill={warna} />
          <rect x="38" y="78" width="244" height="14" fill={warna} opacity="0.75" />
          <Papan teks={papan} warna={warna} x={90} y={100} lebar={140} />
          <rect x="62" y="146" width="196" height="7" fill="#A67C52" />
          <rect x="67" y="153" width="186" height="55" fill="#EAE3D6" />
          <Lencana inisial={inisial} warna={warna} x={160} y={181} />
        </>
      )}

      {bentuk === 'meja' && (
        <>
          <rect x="56" y="50" width="5" height="158" fill="#C9C4BA" />
          <rect x="259" y="50" width="5" height="158" fill="#C9C4BA" />
          <rect x="44" y="40" width="232" height="10" fill={warna} />
          <rect x="44" y="50" width="232" height="14" fill={warna} opacity="0.75" />
          <rect x="70" y="138" width="180" height="8" fill="#A67C52" />
          <rect x="76" y="146" width="7" height="62" fill="#7A5838" />
          <rect x="237" y="146" width="7" height="62" fill="#7A5838" />
          <Lencana inisial={inisial} warna={warna} x={104} y={168} />
          <Papan teks={papan} warna={warna} x={126} y={153} lebar={106} />
        </>
      )}

      {bentuk === 'gerobak' && (
        <>
          <rect x="86" y="62" width="5" height="56" fill="#C9C4BA" />
          <rect x="229" y="62" width="5" height="56" fill="#C9C4BA" />
          <path d="M66 62 Q160 18 254 62 Z" fill={warna} />
          <rect x="66" y="62" width="188" height="10" fill={warna} opacity="0.75" />
          <rect x="70" y="116" width="180" height="7" fill="#A67C52" />
          <rect x="76" y="123" width="168" height="58" fill="#EAE3D6" />
          <rect x="64" y="148" width="10" height="60" rx="5" fill="#5C5449" />
          <rect x="246" y="148" width="10" height="60" rx="5" fill="#5C5449" />
          <Lencana inisial={inisial} warna={warna} x={102} y={152} />
          <Papan teks={papan} warna={warna} x={126} y={137} lebar={108} />
        </>
      )}
    </svg>
  );
}
