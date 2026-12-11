// HALAMAN TES (404 di production): isi data surat, unggah ttd & cap, lihat PDF langsung.
import { useState } from 'react'
import { DATA_CONTOH } from '@/lib/pdf/contoh'

export async function getServerSideProps() {
  if (process.env.NODE_ENV === 'production') return { notFound: true }
  return { props: {} }
}

const KOLOM = [
  ['nomor', 'Nomor reservasi'],
  ['namaUsaha', 'Nama usaha'],
  ['namaPemilik', 'Nama pemilik'],
  ['acara', 'Nama acara'],
  ['tanggalAcara', 'Tanggal acara (lengkap)'],
  ['tanggalAcaraPendek', 'Tanggal acara (pendek, di kartu)'],
  ['tahunAcara', 'Tahun acara'],
  ['lokasi', 'Lokasi'],
  ['kodeBooth', 'Kode booth'],
  ['ukuran', 'Ukuran booth'],
  ['fasilitas', 'Fasilitas'],
  ['nominal', 'Nominal (angka saja)'],
  ['diverifikasiPada', 'Waktu verifikasi (ISO)'],
  ['kontakNama', 'Nama kontak panitia'],
  ['kontakWa', 'WhatsApp panitia'],
  ['penandatanganNama', 'Nama penandatangan'],
  ['penandatanganJabatan', 'Jabatan penandatangan'],
]

function bacaGambar(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null)
    if (!['image/png', 'image/jpeg'].includes(file.type)) return reject(new Error('Gambar harus PNG atau JPG'))
    if (file.size > 1024 * 1024) return reject(new Error('Gambar maksimal 1 MB'))
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(new Error('Gagal membaca gambar'))
    r.readAsDataURL(file)
  })
}

export default function DevSurat() {
  const [data, setData] = useState(DATA_CONTOH)
  const [fileTtd, setFileTtd] = useState(null)
  const [fileCap, setFileCap] = useState(null)
  const [pdfUrl, setPdfUrl] = useState('')
  const [pesan, setPesan] = useState('')
  const [memuat, setMemuat] = useState(false)

  async function buatPdf(e) {
    e.preventDefault()
    setMemuat(true)
    setPesan('')
    try {
      const [ttd, cap] = await Promise.all([bacaGambar(fileTtd), bacaGambar(fileCap)])
      const r = await fetch('/api/dev/tes-surat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data, ttd, cap }),
      })
      if (!r.ok) throw new Error((await r.json()).error || 'Gagal membuat PDF')
      const blob = await r.blob()
      if (pdfUrl) URL.revokeObjectURL(pdfUrl)
      setPdfUrl(URL.createObjectURL(blob))
    } catch (err) {
      setPesan(err.message)
    } finally {
      setMemuat(false)
    }
  }

  const gayaInput = { padding: 8, border: '1px solid #ccc', borderRadius: 6, width: '100%' }

  return (
    <main style={{ maxWidth: 960, margin: '32px auto', padding: '0 16px', fontFamily: 'sans-serif' }}>
      <h1>Tes Surat Konfirmasi (dev)</h1>
      <p style={{ color: '#666' }}>
        Ubah isian, unggah ttd/cap (PNG latar transparan, maks 1 MB), lalu klik Buat PDF.
        Kalau cap kosong, surat memakai cap buatan sistem.
      </p>

      <form onSubmit={buatPdf}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {KOLOM.map(([kunci, label]) => (
            <label key={kunci} style={{ display: 'grid', gap: 4, fontSize: 13 }}>
              {label}
              <input
                style={gayaInput}
                value={data[kunci] ?? ''}
                onChange={(e) => setData({ ...data, [kunci]: e.target.value })}
              />
            </label>
          ))}
          <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
            Gambar tanda tangan
            <input type="file" accept="image/png,image/jpeg" onChange={(e) => setFileTtd(e.target.files[0] ?? null)} />
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
            Gambar cap
            <input type="file" accept="image/png,image/jpeg" onChange={(e) => setFileCap(e.target.files[0] ?? null)} />
          </label>
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <button type="submit" disabled={memuat} style={{ padding: '10px 18px' }}>
            {memuat ? 'Membuat PDF…' : 'Buat PDF'}
          </button>
          <button type="button" onClick={() => setData(DATA_CONTOH)} style={{ padding: '10px 18px' }}>
            Kembalikan contoh
          </button>
        </div>
      </form>

      {pesan && <p style={{ color: '#c00', marginTop: 12 }}>{pesan}</p>}

      {pdfUrl && (
        <iframe src={pdfUrl} title="Pratinjau surat" style={{ width: '100%', height: 1000, marginTop: 20, border: '1px solid #ddd' }} />
      )}
    </main>
  )
}