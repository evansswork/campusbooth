// Hero Beranda · editorial Noir & Champagne dengan ilustrasi booth isometrik beranimasi.
import { statusPendaftaran } from '@/components/KartuAcara'
import { ButtonLink, Icon, useCountUp } from '@/components/ui'
import { rupiah, rupiahSingkat, tanggalPendek } from '@/lib/format'

const KLUSTER_BOOTH = [
  { cx: 292, cy: 96, atap: '#3E3A35' },
  { cx: 334, cy: 116, atap: '#9FD8C0', glass: true },
  { cx: 376, cy: 136, atap: '#E5D5BC', glass: true, sorot: true },
  { cx: 418, cy: 156, atap: '#D98FA3', glass: true },
  { cx: 460, cy: 176, atap: '#8F6D3F' },
  { cx: 502, cy: 196, atap: '#9FD8C0', glass: true },

  { cx: 238, cy: 124, atap: '#9FD8C0', glass: true },
  { cx: 280, cy: 144, atap: '#8B3A3A' },
  { cx: 322, cy: 164, atap: '#3E3A35' },
  { cx: 364, cy: 184, atap: '#D98FA3', glass: true },
  { cx: 406, cy: 204, atap: '#9FD8C0', glass: true },
  { cx: 448, cy: 224, atap: '#8F6D3F' },

  { cx: 184, cy: 152, atap: '#3B4D6B' },
  { cx: 226, cy: 172, atap: '#D98FA3', glass: true },
  { cx: 268, cy: 192, atap: '#9FD8C0', glass: true },
  { cx: 310, cy: 212, atap: '#8B3A3A' },
  { cx: 352, cy: 232, atap: '#9FD8C0', glass: true },
  { cx: 394, cy: 252, atap: '#D98FA3', glass: true },
]

function IlustrasiBooth({ kode }) {
  const sorot = KLUSTER_BOOTH.find((k) => k.sorot)
  return (
    <svg
      viewBox="0 -24 760 396"
      className="h-auto w-full drop-shadow-[0_32px_56px_rgba(0,0,0,0.65)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="hb-ground" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1E1C19" />
          <stop offset="55%" stopColor="#161513" />
          <stop offset="100%" stopColor="#100F0E" />
        </linearGradient>
        <radialGradient id="hb-spot" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#E5D5BC" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#E5D5BC" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Ketebalan 3D sisi bawah lantai supaya tampak seperti panggung/plat lantai utuh */}
      <polygon points="16,165 390,352 390,364 16,177" fill="#181613" stroke="#C9A97A" strokeOpacity="0.32" strokeWidth="1" />
      <polygon points="390,352 744,175 744,187 390,364" fill="#11100E" stroke="#C9A97A" strokeOpacity="0.22" strokeWidth="1" />

      {/* Permukaan lantai isometrik yang lebih lebar & lega */}
      <polygon points="370,-12 744,175 390,352 16,165" fill="url(#hb-ground)" />
      <polygon
        points="370,6 712,177 390,338 48,167"
        fill="none"
        stroke="#2E2B27"
        strokeOpacity="0.85"
        strokeWidth="1"
      />
      <polygon
        className="cb-draw"
        pathLength="1400"
        points="370,-12 744,175 390,352 16,165"
        fill="none"
        stroke="#C9A97A"
        strokeOpacity="0.68"
        strokeWidth="1.6"
      />

      {/* Jalur lorong antar barisan booth */}
      <line x1="305" y1="78" x2="570" y2="210" stroke="#2E2B27" strokeWidth="1" strokeDasharray="4 6" />
      <line x1="235" y1="113" x2="500" y2="245" stroke="#2E2B27" strokeWidth="1" strokeDasharray="4 6" />
      <line x1="181" y1="140" x2="446" y2="272" stroke="#2E2B27" strokeWidth="1" strokeDasharray="4 6" />

      {/* Penanda area pintu masuk di sisi depan lantai */}
      <g className="cb-fade-in" style={{ animationDelay: '500ms' }}>
        <polygon
          points="215,223 283,257 261,268 193,234"
          fill="#24211D"
          stroke="#C9A97A"
          strokeOpacity="0.45"
          strokeWidth="1"
        />
      </g>

      {/* Panggung */}
      <g className="cb-booth-in" style={{ animationDelay: '250ms' }}>
        <polygon points="392,70 526,134 500,149 366,85" fill="#E5D5BC" />
        <polygon points="366,85 500,149 500,160 366,96" fill="#B8A07A" />
        <polygon points="526,134 500,149 500,160 526,145" fill="#9A8360" />
      </g>

      {/* Sorotan lampu pada booth unggulan */}
      {sorot && <ellipse cx={sorot.cx} cy={sorot.cy + 14} rx="44" ry="22" fill="url(#hb-spot)" className="cb-fade-in" style={{ animationDelay: '1300ms' }} />}

      {/* Petak booth berjatuhan satu per satu */}
      {KLUSTER_BOOTH.map((k, idx) => {
        const { cx, cy } = k
        return (
          <g key={idx} className="cb-booth-in" style={{ animationDelay: `${350 + idx * 45}ms` }}>
            <polygon
              points={`${cx - 18},${cy} ${cx},${cy + 9} ${cx},${cy + 25} ${cx - 18},${cy + 16}`}
              fill={k.glass ? k.atap : '#CFC7B9'}
              fillOpacity={k.glass ? '0.68' : '1'}
            />
            <polygon
              points={`${cx + 18},${cy} ${cx},${cy + 9} ${cx},${cy + 25} ${cx + 18},${cy + 16}`}
              fill={k.glass ? k.atap : '#B8AFA0'}
              fillOpacity={k.glass ? '0.48' : '1'}
            />
            <polygon
              points={`${cx},${cy - 9} ${cx + 18},${cy} ${cx},${cy + 9} ${cx - 18},${cy}`}
              fill={k.atap}
              fillOpacity={k.glass ? '0.9' : '1'}
            />
          </g>
        )
      })}

      {/* Label mengambang di atas booth unggulan */}
      {sorot && (
        <g transform={`translate(${sorot.cx}, ${sorot.cy - 26})`}>
          <g className="cb-fade-in" style={{ animationDelay: '1250ms' }}>
            <g className="cb-svg-float">
              <rect x="-48" y="-13" width="96" height="22" rx="11" fill="#131312" stroke="#E5D5BC" strokeWidth="1" />
              <circle cx="-34" cy="-2" r="3" fill="#9FD8C0" />
              <text x="5" y="2" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#F2EEE7">
                {kode} · Tersedia
              </text>
              <line x1="0" y1="9" x2="0" y2="18" stroke="#E5D5BC" strokeOpacity="0.6" strokeWidth="1" />
            </g>
          </g>
        </g>
      )}
    </svg>
  )
}

export default function HeroBeranda({ acara, acaraUtama, statUtama, boothSorot, onGantiAcara }) {
  const daftar = statusPendaftaran(acaraUtama)
  const total = useCountUp(statUtama.total)
  const tersedia = useCountUp(statUtama.available)
  const kode = boothSorot?.code || 'A3'
  const hrefDenah = acaraUtama ? `/acara/${acaraUtama.slug}` : '/acara'

  const teksStatus = daftar?.buka
    ? `Pendaftaran buka · tutup ${tanggalPendek(acaraUtama.registration_closes_at)}`
    : daftar?.detail || 'Edisi kampus'

  return (
    <section className="relative isolate overflow-hidden border-b border-line">
      {/* ---------- Latar: cahaya bergerak, grid halus, wordmark BAZAR ---------- */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="cb-glow absolute -top-48 right-[-12%] h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle,rgba(229,213,188,0.16),transparent_65%)]" />
        <div
          className="cb-glow absolute bottom-[-35%] left-[-12%] h-[480px] w-[480px] rounded-full bg-[radial-gradient(circle,rgba(159,216,192,0.08),transparent_65%)]"
          style={{ animationDelay: '-7s' }}
        />
        <div className="absolute inset-0 [background-image:linear-gradient(to_right,rgba(46,43,39,0.45)_1px,transparent_1px),linear-gradient(to_bottom,rgba(46,43,39,0.45)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_70%_60%_at_65%_40%,black,transparent)]" />
        <div className="absolute inset-x-0 -bottom-[0.18em] text-center font-display text-[26vw] leading-none font-extrabold tracking-[-0.05em] text-transparent select-none [-webkit-text-stroke:1px_rgba(229,213,188,0.09)] xl:text-[320px]">
          BAZAR
        </div>
      </div>

      <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-4 pt-10 pb-16 sm:px-6 sm:pt-14 lg:grid-cols-12 lg:gap-8 lg:px-8 lg:pt-18 lg:pb-24">
        {/* ---------- Kolom kiri: copy + aksi ---------- */}
        <div className="lg:col-span-5">
          <div
            className="cb-fade-up inline-flex items-center gap-2.5 rounded-full border border-line bg-surface/70 px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.16em] text-ink-2 uppercase backdrop-blur"
            style={{ animationDelay: '0ms' }}
          >
            <span className="relative flex h-2 w-2">
              {daftar?.buka && <span className="cb-ping absolute inline-flex h-full w-full rounded-full bg-tersedia" />}
              <span className={`relative inline-flex h-2 w-2 rounded-full ${daftar?.buka ? 'bg-tersedia' : 'bg-primary'}`} />
            </span>
            {teksStatus}
          </div>

          <h1
            className="cb-fade-up mt-6 font-display text-[2.35rem] leading-[1.06] font-extrabold tracking-[-0.03em] text-ink sm:text-5xl xl:text-[3.45rem]"
            style={{ animationDelay: '80ms' }}
          >
            Sewa booth bazar kampus,{' '}
            <span className="cb-text-shine">pilih langsung dari denah.</span>
          </h1>

          <p
            className="cb-fade-up mt-5 max-w-lg text-[15px] leading-relaxed text-ink-2 sm:text-base"
            style={{ animationDelay: '160ms' }}
          >
            Lihat lapak yang masih kosong secara realtime, ajukan proposal, bayar setelah disetujui, lalu terima
            surat konfirmasi ber-QR tanpa chat bolak-balik.
          </p>

          {/* Pemilih acara + CTA */}
          <div
            className="cb-fade-up mt-8 flex max-w-xl flex-col gap-3 sm:flex-row sm:items-stretch"
            style={{ animationDelay: '240ms' }}
          >
            <label className="group relative flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-full border border-line bg-surface/80 py-2 pr-4 pl-5 shadow-lg backdrop-blur transition-colors duration-300 focus-within:border-primary hover:border-primary/45">
              <Icon name="calendar" size={16} className="text-primary" />
              <span className="min-w-0 flex-1">
                <span className="block text-[9px] font-semibold tracking-[0.2em] text-muted uppercase">Acara</span>
                {acara.length > 0 ? (
                  <select
                    aria-label="Pilih acara"
                    value={acaraUtama?.slug || ''}
                    onChange={(e) => onGantiAcara(e.target.value)}
                    className="w-full cursor-pointer appearance-none truncate bg-transparent pr-2 text-sm font-bold text-ink outline-none"
                  >
                    {acara.map((a) => (
                      <option key={a.id} value={a.slug} className="bg-surface text-ink">
                        {a.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="block text-sm font-semibold text-ink-2">Belum ada acara aktif</span>
                )}
              </span>
              <Icon
                name="chevron-down"
                size={16}
                className="pointer-events-none text-muted transition duration-300 group-hover:translate-y-0.5 group-hover:text-ink"
              />
            </label>
            <ButtonLink href={hrefDenah} size="lg" className="h-[54px] rounded-full px-7 font-bold">
              Lihat denah <span className="cb-arrow">→</span>
            </ButtonLink>
          </div>

          <a
            href="#cara-menyewa"
            className="cb-fade-up group mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2 transition-colors hover:text-primary"
            style={{ animationDelay: '300ms' }}
          >
            Belum pernah sewa? Lihat cara menyewa
            <Icon name="chevron-down" size={14} className="transition-transform duration-300 group-hover:translate-y-0.5" />
          </a>

          {/* Metrik */}
          <dl
            className="cb-fade-up mt-10 grid max-w-xl grid-cols-3 divide-x divide-line border-t border-line pt-6"
            style={{ animationDelay: '360ms' }}
          >
            <div className="flex flex-col-reverse pr-4">
              <dt className="mt-1 text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">Booth</dt>
              <dd className="font-display text-3xl font-extrabold text-ink tabular-nums sm:text-4xl">{total}</dd>
            </div>
            <div className="flex flex-col-reverse px-4 sm:px-6">
              <dt className="mt-1 text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">Tersedia</dt>
              <dd className="font-display text-3xl font-extrabold text-tersedia tabular-nums sm:text-4xl">{tersedia}</dd>
            </div>
            <div className="flex flex-col-reverse pl-4 sm:pl-6">
              <dt className="mt-1 text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">Mulai dari</dt>
              <dd className="font-display text-3xl font-extrabold text-ink sm:text-4xl">
                {rupiahSingkat(statUtama.minPrice || 500000)}
              </dd>
            </div>
          </dl>
        </div>

        {/* ---------- Kolom kanan: ilustrasi ---------- */}
        <div className="relative lg:col-span-7">
          <div className="relative mx-auto w-full max-w-[760px] lg:-mr-4">
            <IlustrasiBooth kode={kode} />

            {daftar?.buka && (
              <div className="cb-fade-in absolute top-0 right-2 sm:right-6" style={{ animationDelay: '900ms' }}>
                <div className="cb-float-rot flex h-24 w-24 flex-col items-center justify-center rounded-full border border-[#131312]/25 bg-[#F2EEE7] px-2.5 text-center shadow-2xl lg:h-28 lg:w-28">
                  <span className="font-display text-[10px] leading-tight font-extrabold tracking-wider text-[#131312] uppercase">
                    Daftar Buka
                  </span>
                  <span className="mt-0.5 text-[10px] leading-tight text-[#5C574F]">
                    tutup {tanggalPendek(acaraUtama.registration_closes_at)}
                  </span>
                </div>
              </div>
            )}

            {/* Kartu mini mengambang */}
            <div className="cb-fade-up absolute -bottom-2 left-1 sm:bottom-2 sm:left-6" style={{ animationDelay: '1400ms' }}>
              <div className="cb-float flex items-center gap-3 rounded-2xl border border-line bg-surface/90 py-2.5 pr-4 pl-2.5 shadow-2xl backdrop-blur" style={{ animationDelay: '-2s' }}>
                <span className="grid h-10 w-10 place-items-center rounded-xl border border-tersedia/40 bg-tersedia-soft font-display text-sm font-extrabold text-tersedia-ink">
                  {kode}
                </span>
                <span>
                  <span className="block text-[10px] font-semibold tracking-[0.16em] text-muted uppercase">Booth tersedia</span>
                  <span className="block font-display text-sm font-bold text-ink">
                    {rupiah(boothSorot?.price || statUtama.minPrice || 500000)}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
