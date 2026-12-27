import Link from 'next/link'
import Layout from '@/components/Layout'
import { Alert, Badge, ButtonLink, Icon, StatusBadge } from '@/components/ui'
import { createClient } from '@/lib/supabase/server'
import { tanggal, tanggalJam } from '@/lib/format'
import { STATUS_ACARA, STATUS_PENGAJUAN } from '@/lib/label'

export async function getServerSideProps(context) {
  const supabase = createClient(context.req, context.res)
  const nomorParam = String(context.params.nomor || '').trim()
  const { data, error } = await supabase.rpc('verify_letter', { p_number: nomorParam })
  const surat = data?.[0] ?? null

  // Ambil slug acara jika acara terbit/selesai agar tombol "Lihat denah acara" bisa langsung ke acara terkait
  let eventSlug = null
  if (surat?.event_name) {
    const { data: ev, error: errAcara } = await supabase
      .from('events')
      .select('slug')
      .eq('name', surat.event_name)
      .maybeSingle()
    // Tautan denah hanya pelengkap; keaslian surat tidak bergantung padanya
    if (errAcara) console.error('Gagal mencari acara untuk surat:', errAcara.message)
    eventSlug = ev?.slug ?? null
  }

  if (error) console.error('Gagal mengecek surat:', error.message)

  return {
    props: {
      nomor: nomorParam,
      surat,
      eventSlug,
      galat: Boolean(error),
    },
  }
}

function Baris({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line py-3.5 text-sm last:border-b-0">
      <span className="text-muted">{label}</span>
      <span className="text-right font-semibold text-ink">{children}</span>
    </div>
  )
}

export default function VerifikasiSurat({ nomor, surat, eventSlug, galat }) {
  const valid = Boolean(surat?.is_valid)
  const judul = galat
    ? 'Surat belum bisa dicek'
    : !surat
    ? 'Surat tidak ditemukan'
    : valid
      ? 'Surat asli dan berlaku'
      : 'Surat tidak berlaku lagi'

  const subjudul = galat
    ? 'Ada gangguan saat menghubungi sistem.'
    : !surat
    ? 'Nomor ini tidak terdaftar di sistem CampusBooth.'
    : valid
      ? 'Diterbitkan CampusBooth dan tercatat resmi di sistem panitia.'
      : 'Reservasi ini sudah dibatalkan, mengundurkan diri, atau acaranya batal.'

  const rentang =
    surat &&
    (surat.end_date && surat.end_date !== surat.start_date
      ? `${tanggal(surat.start_date)} – ${tanggal(surat.end_date)}`
      : tanggal(surat.start_date))

  return (
    <Layout title="Verifikasi surat" lebar="max-w-2xl">
      <div className="py-4">
        <Link
          href="/verifikasi"
          className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-ink-2 hover:text-primary sm:text-sm"
        >
          <Icon name="back" size={15} />
          <span>Kembali ke Cek surat</span>
        </Link>
        <p className="mb-4 text-center font-mono text-xs text-muted">
          verifikasi/{surat?.reservation_number || nomor}
        </p>

        <div className="overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl">
          {/* Header status (D14) */}
          <div className="flex items-center gap-4 border-b border-line bg-[#161513] px-6 py-6 sm:px-8">
            <div
              className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ${
                !surat
                  ? 'bg-danger-soft text-danger-ink'
                  : valid
                    ? 'bg-primary text-[#131312]'
                    : 'bg-dipesan-soft text-dipesan-ink'
              }`}
            >
              <Icon name={!surat ? 'alert' : valid ? 'check' : 'alert'} size={22} />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold text-ink sm:text-2xl">{judul}</h1>
              <p className="mt-0.5 text-xs text-ink-2 sm:text-sm">{subjudul}</p>
            </div>
          </div>

          {/* Isi detail */}
          <div className="px-6 py-5 sm:px-8">
            {galat && <Alert warna="bad" className="mb-4">
              Ini bukan berarti suratnya palsu. Muat ulang halaman ini beberapa saat lagi.
            </Alert>}

            {!surat && !galat && (
              <Alert warna="bad" judul="Surat tidak terdaftar">
                Nomor <b className="font-mono">{nomor}</b> tidak ada di sistem. Periksa kembali penulisan nomor atau hubungi panitia acara untuk memastikan.
              </Alert>
            )}

            {surat && (
              <div>
                <Baris label="Nomor surat">
                  <span className="font-mono">{surat.reservation_number}</span>
                </Baris>
                <Baris label="Acara">
                  {surat.event_name}{rentang ? `, ${rentang}` : ''}
                </Baris>
                <Baris label="Lokasi">{surat.location}</Baris>
                <Baris label="Booth">{surat.booth_code}</Baris>
                <Baris label="Nama usaha">{surat.business_name}</Baris>
                <Baris label="Status">
                  {valid ? (
                    <Badge warna="tersedia">Terkonfirmasi</Badge>
                  ) : (
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <StatusBadge peta={STATUS_PENGAJUAN} status={surat.status} />
                      {surat.event_status === 'cancelled' && (
                        <StatusBadge peta={STATUS_ACARA} status={surat.event_status} />
                      )}
                    </div>
                  )}
                </Baris>
                {surat.verified_at && (
                  <Baris label="Diverifikasi">{tanggalJam(surat.verified_at)}</Baris>
                )}
              </div>
            )}

            <div className="mt-6 flex flex-wrap gap-3">
              {eventSlug && (
                <ButtonLink href={`/acara/${eventSlug}`} varian={valid ? 'primary' : 'secondary'}>
                  Lihat denah acara
                </ButtonLink>
              )}
              <ButtonLink href="/verifikasi" varian="secondary">
                Cek nomor lain
              </ButtonLink>
            </div>
          </div>
        </div>

        <p className="mt-4 px-2 text-xs leading-relaxed text-muted">
          Halaman verifikasi publik tidak menampilkan nominal transaksi, email, atau nomor WhatsApp demi menjaga privasi tenant.
        </p>
      </div>
    </Layout>
  )
}
