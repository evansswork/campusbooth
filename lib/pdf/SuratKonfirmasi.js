// Surat Konfirmasi Reservasi Booth (PDF A4, 1 halaman).
// Gaya: tema A1 Noir & Champagne (kepala gelap + baris titik seperti email D15, kertas gading D06).
import { Document, Page, View, Text, Image, StyleSheet } from '@react-pdf/renderer'
import { daftarkanFont } from './fonts'
import { KETENTUAN } from '../ketentuan'
import { rupiah, tanggal, tanggalJam, tanggalAngka } from '../format'

daftarkanFont()

const W = {
  kertas: '#F4EFE6', kertas2: '#EAE3D6', kertasTerang: '#FBF8F2',
  tinta: '#1A1816', tinta2: '#3A3834', muted: '#6E675C', muted2: '#5C574F',
  malam: '#0F0F0E', gelap: '#131312', ink: '#F2EEE7', inkMuted: '#938D83', ink2: '#B9B2A7',
  champagne: '#E5D5BC', tan: '#C9A97A', emas: '#8C7A57', garis: '#DDD5C8',
  hijauSoft: '#1B2A24', hijauGaris: '#2F4A3F', hijau: '#9FD8C0', hijauInk: '#A9E0C9',
  tintaCap: '#3B3F9E',
}
const PX = 42 // margin kiri-kanan
const CAP = 94 // diameter cap

const s = StyleSheet.create({
  page: { backgroundColor: W.kertas, fontFamily: 'Inter', fontSize: 9.5, color: W.tinta },

  // Kepala gelap
  band: { backgroundColor: W.malam, height: 190, paddingTop: 30, paddingHorizontal: PX, position: 'relative', overflow: 'hidden' },
  hantu: { position: 'absolute', right: 30, bottom: -6, fontFamily: 'Montserrat', fontWeight: 800,
    fontSize: 140, lineHeight: 1, letterSpacing: -6, color: W.champagne, opacity: 0.09 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logo: { flexDirection: 'row', alignItems: 'center' },
  tanda: { width: 19, height: 19, marginRight: 7, justifyContent: 'space-between' },
  barisPetak: { flexDirection: 'row', justifyContent: 'space-between' },
  petak: { width: 8, height: 8, borderRadius: 2, borderWidth: 1.1, borderColor: W.champagne },
  petakIsi: { width: 8, height: 8, borderRadius: 2, backgroundColor: W.champagne },
  wordmark: { fontFamily: 'Montserrat', fontSize: 11.5, letterSpacing: 1.7, color: W.ink },
  noLabel: { fontSize: 6.5, color: W.inkMuted, letterSpacing: 1.2, textAlign: 'right' },
  noNilai: { fontSize: 11, fontWeight: 600, color: W.champagne, textAlign: 'right', marginTop: 2 },
  dots: { flexDirection: 'row', alignItems: 'center', marginTop: 16, marginBottom: 12 },
  eyebrowBaris: { flexDirection: 'row', alignItems: 'center' },
  eyebrow: { fontFamily: 'Montserrat', fontWeight: 700, fontSize: 7, letterSpacing: 2.4, color: W.champagne },
  eyebrowGaris: { width: 22, height: 1.2, backgroundColor: W.champagne, marginLeft: 8 },
  judul: { fontFamily: 'Montserrat', fontWeight: 800, fontSize: 24, lineHeight: 1.1, color: W.ink, marginTop: 7, letterSpacing: -0.3 },
  pill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginTop: 10,
    backgroundColor: W.hijauSoft, borderWidth: 0.75, borderColor: W.hijauGaris, borderRadius: 99,
    paddingVertical: 3.5, paddingLeft: 7, paddingRight: 9 },
  pillTitik: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: W.hijau, marginRight: 5 },
  pillTeks: { fontSize: 7, fontWeight: 600, letterSpacing: 1, color: W.hijauInk },

  // Isi
  isi: { paddingHorizontal: PX, paddingTop: 22 },
  intro: { fontSize: 9.6, lineHeight: 1.55, color: W.tinta2 },
  tebal: { fontWeight: 600, color: W.tinta },
  kartuBaris: { flexDirection: 'row', marginTop: 16, marginBottom: 20 },
  kartu: { flex: 1, backgroundColor: W.kertas2, borderRadius: 8, padding: 12 },
  kartuGelap: { backgroundColor: W.gelap },
  kartuLabel: { fontSize: 6.5, fontWeight: 600, letterSpacing: 1.1, color: W.muted },
  kartuNilai: { fontFamily: 'Montserrat', fontWeight: 800, fontSize: 15, marginTop: 4, color: W.tinta },
  kartuKet: { fontSize: 7.5, color: W.muted2, marginTop: 2 },
  seksi: { fontFamily: 'Montserrat', fontWeight: 700, fontSize: 7, letterSpacing: 2, color: W.emas, marginBottom: 4 },
  gridBaris: { flexDirection: 'row' },
  sel: { flex: 1, borderBottomWidth: 0.75, borderBottomColor: W.garis, paddingTop: 8, paddingBottom: 8.5 },
  selLabel: { fontSize: 6.8, fontWeight: 500, letterSpacing: 0.8, color: W.muted },
  selNilai: { fontSize: 9.6, fontWeight: 600, marginTop: 2 },
  ketentuan: { marginTop: 18, backgroundColor: W.kertasTerang, borderLeftWidth: 2.5, borderLeftColor: W.tan,
    borderTopRightRadius: 6, borderBottomRightRadius: 6, paddingVertical: 8, paddingHorizontal: 11 },
  ketJudul: { fontFamily: 'Montserrat', fontWeight: 700, fontSize: 6.5, letterSpacing: 1.2, color: W.emas, marginBottom: 2 },
  ketTeks: { fontSize: 8.6, lineHeight: 1.5, color: W.tinta2 },

  bawah: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20 },
  verif: { width: 330, flexDirection: 'row', alignItems: 'center', borderWidth: 0.75, borderColor: W.garis,
    borderRadius: 8, paddingVertical: 9, paddingHorizontal: 11 },
  qr: { width: 54, height: 54, marginRight: 10 },
  verifJudul: { fontSize: 9.6, fontWeight: 600 },
  verifKet: { fontSize: 7.6, color: W.muted2, marginTop: 2 },
  verifLink: { fontSize: 7.8, fontWeight: 600, marginTop: 1 },

  // Tanda verifikasi + cap
  ttd: { width: 160, height: 118, position: 'relative' },
  ttdLabel: { fontSize: 7, color: W.muted, textAlign: 'center' },
  ttdNama: { position: 'absolute', bottom: 12, left: 18, right: 18, borderTopWidth: 0.75, borderTopColor: W.tinta,
    paddingTop: 3, fontSize: 8.6, fontWeight: 600, textAlign: 'center' },
  ttdJabatan: { position: 'absolute', bottom: 0, left: 0, right: 0, fontSize: 6.8, color: W.muted, textAlign: 'center' },
  ttdGambar: { position: 'absolute', left: 44, top: 34, width: 100, height: 50, objectFit: 'contain' },
  capGambar: { position: 'absolute', left: 22, top: 14, width: 90, height: 90, objectFit: 'contain', opacity: 0.85 },
  cap: { position: 'absolute', left: 30, top: 16, width: CAP, height: CAP, opacity: 0.82, transform: 'rotate(-14deg)' },
  capLuar: { position: 'absolute', top: 0, left: 0, width: CAP, height: CAP, borderRadius: CAP / 2,
    borderWidth: 1.8, borderColor: W.tintaCap },
  capDalam: { position: 'absolute', top: 15, left: 15, width: CAP - 30, height: CAP - 30, borderRadius: (CAP - 30) / 2,
    borderWidth: 0.9, borderColor: W.tintaCap, alignItems: 'center', justifyContent: 'center' },
  capHurufWadah: { position: 'absolute', top: 0, left: 0, width: CAP, height: CAP },
  capHuruf: { position: 'absolute', top: 4.6, left: 0, right: 0, textAlign: 'center',
    fontFamily: 'Montserrat', fontWeight: 700, fontSize: 5.8, color: W.tintaCap },
  capUtama: { fontFamily: 'Montserrat', fontWeight: 800, fontSize: 8.5, letterSpacing: 0.5, color: W.tintaCap },
  capSub: { fontFamily: 'Montserrat', fontWeight: 700, fontSize: 5.5, letterSpacing: 0.4, color: W.tintaCap, marginTop: 1.5 },
  capTanggal: { fontFamily: 'Montserrat', fontWeight: 500, fontSize: 5.5, color: W.tintaCap, marginTop: 2,
    paddingTop: 1.5, borderTopWidth: 0.6, borderTopColor: W.tintaCap },

  footer: { position: 'absolute', bottom: 22, left: PX, right: PX, flexDirection: 'row',
    justifyContent: 'space-between', borderTopWidth: 0.75, borderTopColor: W.garis, paddingTop: 6,
    fontSize: 6.8, color: W.muted },
})

function Logo() {
  return (
    <View style={s.logo}>
      <View style={s.tanda}>
        <View style={s.barisPetak}><View style={s.petak} /><View style={s.petak} /></View>
        <View style={s.barisPetak}><View style={s.petak} /><View style={s.petakIsi} /></View>
      </View>
      <Text style={s.wordmark}>
        <Text style={{ fontWeight: 500 }}>CAMPUS</Text>
        <Text style={{ fontWeight: 800 }}>BOOTH</Text>
      </Text>
    </View>
  )
}

function BarisTitik() {
  return (
    <View style={s.dots}>
      {Array.from({ length: 14 }).map((_, i) => {
        const besar = i % 3 === 0
        const d = besar ? 4.5 : 3
        return (
          <View key={i} style={{ width: d, height: d, borderRadius: d / 2, marginRight: 9,
            backgroundColor: W.champagne, opacity: besar ? 1 : 0.85 }} />
        )
      })}
    </View>
  )
}

function Kartu({ label, nilai, ket, gelap }) {
  return (
    <View style={[s.kartu, gelap && s.kartuGelap]}>
      <Text style={[s.kartuLabel, gelap && { color: W.inkMuted }]}>{label}</Text>
      <Text style={[s.kartuNilai, gelap && { color: W.champagne }]}>{nilai}</Text>
      <Text style={[s.kartuKet, gelap && { color: W.ink2 }]}>{ket}</Text>
    </View>
  )
}

function Sel({ label, nilai }) {
  return (
    <View style={s.sel}>
      <Text style={s.selLabel}>{label}</Text>
      <Text style={s.selNilai}>{nilai}</Text>
    </View>
  )
}

function GridBaris({ kiri, kanan }) {
  return (
    <View style={s.gridBaris}>
      <Sel {...kiri} />
      <View style={{ width: 22 }} />
      <Sel {...kanan} />
    </View>
  )
}

// Cap bulat seperti stempel karet: teks melingkar + tulisan LUNAS di tengah.
// Dipakai kalau Ketua belum mengunggah cap sendiri.
function Cap({ acara, tanggalCap }) {
  const lingkar = `PANITIA ${acara.toUpperCase()} • CAMPUSBOOTH • `
  const huruf = lingkar.split('')
  return (
    <View style={s.cap}>
      <View style={s.capLuar} />
      {huruf.map((h, i) => (
        <View key={i} style={[s.capHurufWadah, { transform: `rotate(${(i * 360) / huruf.length}deg)` }]}>
          <Text style={s.capHuruf}>{h}</Text>
        </View>
      ))}
      <View style={s.capDalam}>
        <Text style={s.capUtama}>LUNAS</Text>
        <Text style={s.capSub}>TERVERIFIKASI</Text>
        <Text style={s.capTanggal}>{tanggalCap}</Text>
      </View>
    </View>
  )
}

// data: { nomor, namaUsaha, namaPemilik, acara, tanggalAcara, tanggalAcaraPendek, tahunAcara, lokasi,
//         kodeBooth, ukuran, fasilitas, nominal, diverifikasiPada, kontakNama, kontakWa,
//         linkVerifikasi, diterbitkanPada, penandatangan?: { nama, jabatan } }
// qr: data URL PNG dari paket `qrcode`
// ttd, cap: data URL / path gambar dari Ketua (opsional)
export default function SuratKonfirmasi({ data, qr, ttd, cap }) {
  const detailBooth = [data.ukuran, data.fasilitas].filter(Boolean).join(', ')
  const linkTampil = data.linkVerifikasi.replace(/^https?:\/\//, '')

  return (
    <Document title={`Surat Konfirmasi ${data.nomor}`} author="CampusBooth" language="id">
      <Page size="A4" style={s.page}>
        <View style={s.band}>
          <Text style={s.hantu}>{data.kodeBooth}</Text>
          <View style={s.top}>
            <Logo />
            <View>
              <Text style={s.noLabel}>NO. RESERVASI</Text>
              <Text style={s.noNilai}>{data.nomor}</Text>
            </View>
          </View>
          <BarisTitik />
          <View style={s.eyebrowBaris}>
            <Text style={s.eyebrow}>SURAT KONFIRMASI RESERVASI BOOTH</Text>
            <View style={s.eyebrowGaris} />
          </View>
          <Text style={s.judul}>Booth {data.kodeBooth} resmi milik{'\n'}{data.namaUsaha}.</Text>
          <View style={s.pill}>
            <View style={s.pillTitik} />
            <Text style={s.pillTeks}>RESERVASI TERKONFIRMASI</Text>
          </View>
        </View>

        <View style={s.isi}>
          <Text style={s.intro}>
            Panitia <Text style={s.tebal}>{data.acara}</Text> menyatakan bahwa reservasi booth di bawah ini telah{' '}
            <Text style={s.tebal}>terkonfirmasi</Text> dan pembayarannya telah diverifikasi. Tunjukkan surat ini
            kepada panitia saat bongkar muat barang.
          </Text>

          <View style={s.kartuBaris}>
            <Kartu gelap label="BOOTH" nilai={data.kodeBooth} ket={detailBooth} />
            <View style={{ width: 8 }} />
            <Kartu label="TANGGAL ACARA" nilai={data.tanggalAcaraPendek} ket={`${data.tahunAcara}, ${data.lokasi}`} />
            <View style={{ width: 8 }} />
            <Kartu label="NOMINAL DIBAYAR" nilai={rupiah(data.nominal)} ket={`Lunas, ${tanggal(data.diverifikasiPada)}`} />
          </View>

          <Text style={s.seksi}>DETAIL RESERVASI</Text>
          <GridBaris kiri={{ label: 'Nama usaha', nilai: data.namaUsaha }} kanan={{ label: 'Pemilik', nilai: data.namaPemilik }} />
          <GridBaris kiri={{ label: 'Acara', nilai: data.acara }} kanan={{ label: 'Lokasi', nilai: data.lokasi }} />
          <GridBaris kiri={{ label: 'Tanggal acara', nilai: data.tanggalAcara }}
            kanan={{ label: 'Kode booth', nilai: [data.kodeBooth, detailBooth].filter(Boolean).join(', ') }} />
          <GridBaris kiri={{ label: 'Tanggal verifikasi', nilai: tanggal(data.diverifikasiPada) }}
            kanan={{ label: 'Kontak panitia', nilai: `${data.kontakNama}, WA ${data.kontakWa}` }} />

          <View style={s.ketentuan}>
            <Text style={s.ketJudul}>KETENTUAN</Text>
            <Text style={s.ketTeks}>{KETENTUAN.replace(/^Ketentuan:\s*/, '').replace(/^./, (c) => c.toUpperCase())}</Text>
          </View>

          <View style={s.bawah}>
            <View style={s.verif}>
              <Image src={qr} style={s.qr} />
              <View>
                <Text style={s.verifJudul}>Cek keaslian surat</Text>
                <Text style={s.verifKet}>Pindai kode QR atau buka tautan berikut</Text>
                <Text style={s.verifLink}>{linkTampil}</Text>
              </View>
            </View>

            <View style={s.ttd}>
              <Text style={s.ttdLabel}>Diverifikasi oleh,</Text>
              {cap ? (
                <Image src={cap} style={s.capGambar} />
              ) : (
                <Cap acara={data.acara} tanggalCap={tanggalAngka(data.diverifikasiPada)} />
              )}
              {ttd ? <Image src={ttd} style={s.ttdGambar} /> : null}
              <Text style={s.ttdNama}>{data.penandatangan?.nama ?? data.kontakNama}</Text>
              <Text style={s.ttdJabatan}>{data.penandatangan?.jabatan ?? `Panitia, ${data.acara}`}</Text>
            </View>
          </View>
        </View>

        <View style={s.footer}>
          <Text>
            Diterbitkan secara elektronik oleh CampusBooth, {tanggalJam(data.diterbitkanPada)}. Keaslian surat dapat dicek melalui kode QR.
          </Text>
          <Text>{data.nomor}</Text>
        </View>
      </Page>
    </Document>
  )
}