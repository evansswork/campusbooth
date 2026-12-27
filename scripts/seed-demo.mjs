// Seed data demo CampusBooth (aman dijalankan berulang kali).
// Pakai:  node --env-file=.env.local scripts/seed-demo.mjs
// Butuh di .env.local: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, SEED_PASSWORD
//
// Yang dibuat:
//   - 13 akun demo (Superadmin, Ketua, 2 panitia, 9 tenant) dengan email
//     campusbooth.business+<peran>@gmail.com, jadi email surat masuk ke inbox tim.
//   - 4 acara: Terbit (pendaftaran buka), Draf, Selesai, Dibatalkan
//   - Pengajuan di semua status, bukti bayar, desain booth, evaluasi,
//     feedback, pembatasan, dan laporan lintas acara.
// Setiap kali dijalankan, hanya 4 acara di SLUG_DEMO yang dihapus lalu dibuat ulang.
//
// Catatan: insert banyak baris sekaligus -> setiap baris HARUS punya kolom yang sama,
// karena kolom yang tidak ditulis diisi null (bukan default).
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import zlib from 'node:zlib'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const KEY = process.env.SUPABASE_SECRET_KEY
const PASSWORD = process.env.SEED_PASSWORD
if (!URL || !KEY) throw new Error('NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SECRET_KEY wajib ada di .env.local')
if (!PASSWORD || PASSWORD.length < 10) throw new Error('Isi SEED_PASSWORD (minimal 10 karakter) di .env.local')

const db = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
// Harus sama dengan slug yang dibuat di bawah. Jangan memakai pola "demo-%":
// acara asli yang slug-nya kebetulan diawali "demo-" bisa ikut terhapus.
const SLUG_DEMO = [
  'demo-bazar-kampus-2027',
  'demo-festival-seni-2027',
  'demo-pekan-kuliner-2026',
  'demo-bazar-ramadan-2027',
]
// Kunci warna booth yang dipakai seed (lihat lib/palet.js)
const WARNA_BOOTH = { emas: '#C9A97A', marun: '#8B3A3A' }
const BUCKETS = ['denah', 'proposal', 'bukti-bayar', 'bukti-refund', 'booth-assets', 'dokumen-acara']

// ---------------------------------------------------------------- utilitas
const cek = (hasil, apa) => {
  if (hasil.error) throw new Error(`${apa}: ${hasil.error.message}`)
  return hasil.data
}
const jam = (n) => new Date(Date.now() + n * 3600 * 1000).toISOString()
const hari = (n) => jam(n * 24)

// PNG sederhana tanpa library: pixel(x, y) -> [r, g, b]
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(tipe, isi) {
  const panjang = Buffer.alloc(4)
  panjang.writeUInt32BE(isi.length)
  const badan = Buffer.concat([Buffer.from(tipe), isi])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(badan))
  return Buffer.concat([panjang, badan, crc])
}
function png(w, h, pixel) {
  const baris = w * 3 + 1
  const mentah = Buffer.alloc(baris * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = pixel(x, y)
      const i = y * baris + 1 + x * 3
      mentah[i] = r
      mentah[i + 1] = g
      mentah[i + 2] = b
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(mentah)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))

// Denah: lantai krem, grid tiap 50 px, jalur tengah, panggung di atas
const gambarDenah = () => {
  const lantai = hex('#EAE3D6'), garis = hex('#D8CFBF'), jalur = hex('#F4EFE6'), panggung = hex('#C9A97A'), tepi = hex('#938D83')
  return png(1200, 750, (x, y) => {
    if (x < 6 || y < 6 || x > 1193 || y > 743) return tepi
    if (y < 60 && x > 450 && x < 750) return panggung
    if (y > 345 && y < 405) return jalur
    if (x % 50 === 0 || y % 50 === 0) return garis
    return lantai
  })
}
const gambarPolos = (warna, w = 240, h = 240) => png(w, h, () => hex(warna))
const gambarLogo = (warna) =>
  png(240, 240, (x, y) => ((x - 120) ** 2 + (y - 120) ** 2 < 95 ** 2 ? hex(warna) : [255, 255, 255]))

// PDF satu halaman untuk proposal
function pdf(judul) {
  const teks = `BT /F1 20 Tf 72 760 Td (${judul.replace(/[()\\]/g, '')}) Tj 0 -30 Td /F1 12 Tf (Proposal demo CampusBooth) Tj ET`
  const obj = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${teks.length}>>\nstream\n${teks}\nendstream`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ]
  let isi = '%PDF-1.4\n'
  const posisi = []
  obj.forEach((o, i) => {
    posisi.push(isi.length)
    isi += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = isi.length
  isi += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n`
  isi += posisi.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
  isi += `trailer\n<</Size ${obj.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(isi, 'latin1')
}

async function unggah(bucket, path, isi, tipe) {
  cek(await db.storage.from(bucket).upload(path, isi, { contentType: tipe, upsert: true }), `unggah ${bucket}/${path}`)
  return path
}

async function hapusFolder(bucket, prefix) {
  const isi = cek(await db.storage.from(bucket).list(prefix, { limit: 1000 }), `list ${bucket}/${prefix}`)
  const file = []
  for (const item of isi) {
    const path = `${prefix}/${item.name}`
    if (item.id) file.push(path)
    else await hapusFolder(bucket, path)
  }
  if (file.length) cek(await db.storage.from(bucket).remove(file), `hapus ${bucket}/${prefix}`)
}

// ---------------------------------------------------------------- akun
const email = (nama) => `campusbooth.business+${nama}@gmail.com`
const AKUN = {
  superadmin: { nama: 'Admin CampusBooth', wa: '081200000001', app: { role: 'superadmin' } },
  ketua: { nama: 'Dimas Prasetyo', wa: '081200000002', app: { can_chair: true } },
  panitia1: { nama: 'Salsa Nabila', wa: '081200000003' },
  panitia2: { nama: 'Bagas Wicaksono', wa: '081200000004' },
  tenant1: { nama: 'Rina Saputri', wa: '081300000001' },
  tenant2: { nama: 'Andi Kurniawan', wa: '081300000002' },
  tenant3: { nama: 'Maya Lestari', wa: '081300000003' },
  tenant4: { nama: 'Yoga Pratama', wa: '081300000004' },
  tenant5: { nama: 'Putri Ayuningtyas', wa: '081300000005' },
  tenant6: { nama: 'Fajar Nugroho', wa: '081300000006' },
  tenant7: { nama: 'Citra Maharani', wa: '081300000007' },
  tenant8: { nama: 'Reza Firmansyah', wa: '081300000008' },
  tenant9: { nama: 'Nadia Paramitha', wa: '081300000009' },
}

async function siapkanAkun() {
  const semua = cek(await db.auth.admin.listUsers({ page: 1, perPage: 1000 }), 'daftar user').users
  const id = {}
  for (const [kunci, a] of Object.entries(AKUN)) {
    const alamat = email(kunci)
    const ada = semua.find((u) => u.email === alamat)
    const atribut = {
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: a.nama, phone_wa: a.wa },
      app_metadata: { role: null, can_chair: false, ...(a.app ?? {}) },
    }
    const hasil = ada
      ? cek(await db.auth.admin.updateUserById(ada.id, atribut), `ubah akun ${alamat}`)
      : cek(await db.auth.admin.createUser({ email: alamat, ...atribut }), `buat akun ${alamat}`)
    id[kunci] = hasil.user.id
    cek(await db.from('profiles').upsert({ id: id[kunci], full_name: a.nama, phone_wa: a.wa }), `profil ${alamat}`)
  }
  return id
}

// ---------------------------------------------------------------- bersihkan
async function bersihkan() {
  const lama = cek(await db.from('events').select('id').in('slug', SLUG_DEMO), 'cari acara demo')
  const ids = lama.map((e) => e.id)
  if (!ids.length) return
  for (const b of BUCKETS) for (const ev of ids) await hapusFolder(b, ev)
  cek(await db.from('cross_event_reports').delete().in('source_event_id', ids), 'hapus laporan')
  cek(await db.from('applications').delete().in('event_id', ids), 'hapus pengajuan')
  cek(await db.from('events').delete().in('id', ids), 'hapus acara')
  console.log(`  ${ids.length} acara demo lama dihapus`)
}

// ---------------------------------------------------------------- pembuat data
const BOOTH = (prefix, harga, fasilitas, y) =>
  Array.from({ length: 6 }, (_, i) => ({
    code: `${prefix}${i + 1}`,
    x_pct: 5 + i * 15,
    y_pct: y,
    w_pct: 7.5,
    h_pct: 12,
    price: harga,
    facilities: fasilitas,
  }))

async function buatAcara(id, a) {
  const evId = randomUUID()
  const denah = a.denah ? `${evId}/denah-1.png` : null
  cek(
    await db.from('events').insert({
      id: evId,
      slug: a.slug,
      name: a.nama,
      description: a.deskripsi,
      location: a.lokasi,
      start_date: a.mulai,
      end_date: a.selesai,
      registration_opens_at: a.buka,
      registration_closes_at: a.tutup,
      payment_bank: 'BCA',
      payment_account_no: '1234567890',
      payment_account_name: 'Panitia Bazar Kampus',
      payment_instructions: 'Transfer sesuai nominal tagihan, lalu unggah bukti transfer.',
      contact_name: 'Salsa Nabila',
      contact_whatsapp: '0812-0000-0003',
      contact_email: email('ketua'),
      service_hours: 'Senin–Jumat, 09.00–17.00 WIB',
      signer_name: 'Dimas Prasetyo',
      signer_title: `Ketua Panitia, ${a.nama}`,
      map_image_path: denah,
      map_width_px: a.denah ? 1200 : null,
      map_height_px: a.denah ? 750 : null,
      area_width_m: 40,
      area_length_m: 25,
      status: a.status,
      first_published_at: a.status === 'draft' ? null : a.buka,
      first_approved_at: a.status === 'draft' ? null : hari(-5),
      cancelled_reason: a.alasanBatal ?? null,
      cancelled_at: a.alasanBatal ? hari(-2) : null,
      created_by: id.ketua,
    }),
    `acara ${a.slug}`
  )
  if (denah) await unggah('denah', denah, gambarDenah(), 'image/png')

  const anggota = [{ event_id: evId, user_id: id.ketua, role: 'ketua', can_edit_map: true, can_verify_payment: true, added_by: null }]
  if (a.panitia) {
    anggota.push(
      { event_id: evId, user_id: id.panitia1, role: 'panitia', can_edit_map: false, can_verify_payment: true, added_by: id.ketua },
      { event_id: evId, user_id: id.panitia2, role: 'panitia', can_edit_map: true, can_verify_payment: false, added_by: id.ketua }
    )
  }
  cek(await db.from('event_members').insert(anggota), `panitia ${a.slug}`)

  const booth = a.booth
    ? cek(
        await db
          .from('booths')
          .insert([
            ...BOOTH('A', 750000, ['listrik 900 W', 'meja', '2 kursi'], 12),
            ...BOOTH('B', 500000, ['meja', '2 kursi'], 62),
          ].map((b) => ({ ...b, event_id: evId })))
          .select('id, code, price'),
        `booth ${a.slug}`
      )
    : []
  const boothId = Object.fromEntries(booth.map((b) => [b.code, b]))
  return { evId, boothId }
}

let nomorDemo = 900000
const STATUS_BAYAR = ['awaiting_payment', 'payment_review', 'confirmed', 'awaiting_refund', 'refunded', 'resigned']
const STATUS_LUNAS = ['confirmed', 'awaiting_refund', 'refunded', 'resigned']

async function buatPengajuan(id, acara, p) {
  const appId = randomUUID()
  const tenant = id[p.tenant]
  const booth = acara.boothId[p.booth]
  const proposal = await unggah('proposal', `${acara.evId}/${tenant}/proposal-1.pdf`, pdf(p.usaha), 'application/pdf')
  const lunas = STATUS_LUNAS.includes(p.status)
  const disetujui = STATUS_BAYAR.includes(p.status)

  const baris = {
    id: appId,
    event_id: acara.evId,
    booth_id: booth.id,
    tenant_id: tenant,
    business_name: p.usaha,
    category: p.kategori,
    description: p.deskripsi,
    proposal_path: proposal,
    price_snapshot: booth.price,
    status: p.status,
    rejected_reason: p.alasan ?? null,
    decided_by: disetujui || p.status === 'rejected' ? id.ketua : null,
    decided_at: disetujui || p.status === 'rejected' ? hari(-6) : null,
    amount: disetujui ? booth.price : null,
    payment_deadline: disetujui ? (p.status === 'awaiting_payment' ? jam(40) : hari(-4)) : null,
    terms_accepted_at: ['payment_review', ...STATUS_LUNAS].includes(p.status) ? hari(-5) : null,
    verified_by: lunas ? id.panitia1 : null,
    verified_at: lunas ? hari(-4) : null,
    reservation_number: lunas ? `CB-2026-${++nomorDemo}` : null,
    cancel_reason: p.alasanBatal ?? null,
    refund_bank: p.refund ? 'BRI' : null,
    refund_account_no: p.refund ? '0987654321' : null,
    refund_account_name: p.refund ? AKUN[p.tenant].nama : null,
  }
  cek(await db.from('applications').insert(baris), `pengajuan ${p.usaha}`)

  if (p.status === 'refunded') {
    const path = await unggah('bukti-refund', `${acara.evId}/${appId}/refund-1.png`, gambarPolos('#C9A97A'), 'image/png')
    cek(await db.from('applications').update({ refund_proof_path: path, refunded_at: hari(-1) }).eq('id', appId), 'refund')
  }

  // Bukti bayar (riwayat): ditolak dulu bila p.buktiDitolak, lalu bukti terakhir
  if (['payment_review', ...STATUS_LUNAS].includes(p.status)) {
    const bukti = []
    if (p.buktiDitolak) {
      bukti.push({
        application_id: appId,
        file_path: await unggah('bukti-bayar', `${acara.evId}/${appId}/bukti-1.png`, gambarPolos('#938D83'), 'image/png'),
        uploaded_at: hari(-5),
        status: 'rejected',
        rejected_reason: 'Nominal transfer tidak sesuai tagihan',
        resubmit_deadline: jam(30),
        reviewed_by: id.panitia1,
        reviewed_at: hari(-4.5),
      })
    }
    bukti.push({
      application_id: appId,
      file_path: await unggah('bukti-bayar', `${acara.evId}/${appId}/bukti-2.png`, gambarPolos('#E5D5BC'), 'image/png'),
      uploaded_at: hari(-4.2),
      status: p.status === 'payment_review' ? 'pending' : 'accepted',
      rejected_reason: null,
      resubmit_deadline: null,
      reviewed_by: p.status === 'payment_review' ? null : id.panitia1,
      reviewed_at: p.status === 'payment_review' ? null : hari(-4),
    })
    cek(await db.from('payment_proofs').insert(bukti), `bukti bayar ${p.usaha}`)
  }

  if (p.desain) {
    const logo = await unggah('booth-assets', `${acara.evId}/${appId}/logo-1.png`, gambarLogo(WARNA_BOOTH[p.desain.warna]), 'image/png')
    cek(
      await db.from('booth_designs').insert({
        application_id: appId,
        template: p.desain.template,
        color: p.desain.warna,
        logo_path: logo,
        sign_text: p.desain.papan,
      }),
      `desain ${p.usaha}`
    )
  }
  return appId
}

// ---------------------------------------------------------------- jalankan
async function main() {
  console.log('1/4 Akun demo')
  const id = await siapkanAkun()

  console.log('2/4 Bersihkan data demo lama')
  await bersihkan()

  console.log('3/4 Acara, booth, pengajuan')
  // A. Acara Terbit, pendaftaran buka (alur utama demo)
  const bazar = await buatAcara(id, {
    slug: 'demo-bazar-kampus-2027',
    nama: 'Bazar Kampus 2027',
    deskripsi: 'Bazar tahunan kampus dengan 12 booth makanan, minuman, dan kerajinan.',
    lokasi: 'Lapangan Rektorat',
    mulai: '2027-03-13',
    selesai: '2027-03-14',
    buka: hari(-10),
    tutup: '2027-02-28T16:59:59Z',
    status: 'published',
    denah: true,
    booth: true,
    panitia: true,
  })
  const bazarApps = {}
  for (const p of [
    { tenant: 'tenant1', booth: 'A1', usaha: 'Es Kopi Rindu', kategori: 'Minuman', status: 'confirmed', desain: { template: 'tenda', warna: 'emas', papan: 'Es Kopi Rindu' } },
    { tenant: 'tenant2', booth: 'A2', usaha: 'Dimsum Mas Andi', kategori: 'Makanan', status: 'confirmed', desain: { template: 'gerobak', warna: 'marun', papan: 'Dimsum Mas Andi' } },
    { tenant: 'tenant3', booth: 'B1', usaha: 'Rajut Maya', kategori: 'Kerajinan', status: 'payment_review', buktiDitolak: true },
    { tenant: 'tenant4', booth: 'B2', usaha: 'Seblak Yoga', kategori: 'Makanan', status: 'awaiting_payment' },
    { tenant: 'tenant5', booth: 'A3', usaha: 'Thai Tea Putri', kategori: 'Minuman', status: 'submitted' },
    { tenant: 'tenant6', booth: 'A3', usaha: 'Kopi Fajar', kategori: 'Minuman', status: 'submitted' },
    { tenant: 'tenant7', booth: 'A4', usaha: 'Sticker Citra', kategori: 'Merchandise', status: 'rejected', alasan: 'Kategori merchandise sudah penuh' },
    { tenant: 'tenant8', booth: 'B3', usaha: 'Burger Reza', kategori: 'Makanan', status: 'submitted' },
    { tenant: 'tenant9', booth: 'B4', usaha: 'Pisang Nugget Nadia', kategori: 'Makanan', status: 'withdrawn' },
  ]) {
    bazarApps[p.tenant] = await buatPengajuan(id, bazar, { deskripsi: `Usaha ${p.kategori.toLowerCase()} milik mahasiswa.`, ...p })
  }

  // B. Acara Draf (untuk editor denah)
  await buatAcara(id, {
    slug: 'demo-festival-seni-2027',
    nama: 'Festival Seni 2027',
    deskripsi: 'Masih disusun. Denah belum final.',
    lokasi: 'Gedung Serbaguna',
    mulai: '2027-05-08',
    selesai: '2027-05-09',
    buka: '2027-03-01T00:00:00Z',
    tutup: '2027-04-25T16:59:59Z',
    status: 'draft',
    denah: true,
    booth: true,
    panitia: true,
  })

  // C. Acara Selesai (feedback, evaluasi, laporan lintas acara)
  const kuliner = await buatAcara(id, {
    slug: 'demo-pekan-kuliner-2026',
    nama: 'Pekan Kuliner 2026',
    deskripsi: 'Pekan kuliner mahasiswa semester ganjil.',
    lokasi: 'Selasar Fakultas Ekonomi',
    mulai: '2026-11-20',
    selesai: '2026-11-21',
    buka: '2026-10-01T00:00:00Z',
    tutup: '2026-11-10T16:59:59Z',
    status: 'finished',
    denah: true,
    booth: true,
  })
  const k = {}
  for (const p of [
    { tenant: 'tenant1', booth: 'A1', usaha: 'Es Kopi Rindu', kategori: 'Minuman', status: 'confirmed' },
    { tenant: 'tenant2', booth: 'A2', usaha: 'Dimsum Mas Andi', kategori: 'Makanan', status: 'confirmed' },
    { tenant: 'tenant3', booth: 'B1', usaha: 'Rajut Maya', kategori: 'Kerajinan', status: 'confirmed' },
    { tenant: 'tenant8', booth: 'B2', usaha: 'Burger Reza', kategori: 'Makanan', status: 'cancelled', alasanBatal: 'Tidak hadir di hari pertama tanpa kabar' },
    { tenant: 'tenant7', booth: 'B3', usaha: 'Sticker Citra', kategori: 'Merchandise', status: 'resigned', alasanBatal: 'Mengundurkan diri H-1' },
  ]) {
    k[p.tenant] = await buatPengajuan(id, kuliner, { deskripsi: `Usaha ${p.kategori.toLowerCase()} milik mahasiswa.`, ...p })
  }
  cek(
    await db.from('tenant_evaluations').insert([
      { application_id: k.tenant1, attendance: 'hadir', cleanliness: 'baik', compliance: 'baik', incident: null, evaluated_by: id.ketua },
      { application_id: k.tenant2, attendance: 'hadir', cleanliness: 'cukup', compliance: 'baik', incident: null, evaluated_by: id.ketua },
      { application_id: k.tenant3, attendance: 'terlambat', cleanliness: 'baik', compliance: 'cukup', incident: 'Datang 1 jam terlambat', evaluated_by: id.ketua },
    ]),
    'evaluasi'
  )
  cek(
    await db.from('event_feedback').insert([
      { application_id: k.tenant1, event_id: kuliner.evId, crowd_rating: 5, location_rating: 4, management_rating: 5, suggestion: 'Tambah colokan listrik di area B.' },
      { application_id: k.tenant2, event_id: kuliner.evId, crowd_rating: 4, location_rating: 3, management_rating: 4, suggestion: 'Lokasi agak jauh dari pintu masuk.' },
    ]),
    'feedback'
  )
  cek(
    await db.from('event_restrictions').insert({ event_id: kuliner.evId, tenant_id: id.tenant8, reason: 'Tidak hadir tanpa kabar', restricted_by: id.ketua }),
    'pembatasan'
  )
  cek(
    await db.from('cross_event_reports').insert([
      {
        tenant_id: id.tenant8, source_event_id: kuliner.evId, reported_by: id.ketua,
        reason: 'Booth kosong sepanjang hari pertama dan tidak bisa dihubungi.',
        status: 'terverifikasi', review_note: 'Sudah dikonfirmasi ke panitia.', reviewed_by: id.superadmin, reviewed_at: hari(-3),
      },
      {
        tenant_id: id.tenant7, source_event_id: kuliner.evId, reported_by: id.ketua,
        reason: 'Mengundurkan diri mendadak H-1 sehingga booth kosong.',
        status: 'menunggu', review_note: null, reviewed_by: null, reviewed_at: null,
      },
    ]),
    'laporan lintas acara'
  )

  // D. Acara Dibatalkan (alur refund)
  const ramadan = await buatAcara(id, {
    slug: 'demo-bazar-ramadan-2027',
    nama: 'Bazar Ramadan 2027',
    deskripsi: 'Dibatalkan karena bentrok jadwal ujian.',
    lokasi: 'Parkiran Timur',
    mulai: '2027-02-20',
    selesai: '2027-02-21',
    buka: hari(-20),
    tutup: '2027-02-10T16:59:59Z',
    status: 'cancelled',
    alasanBatal: 'Bentrok dengan jadwal ujian akhir semester',
    denah: true,
    booth: true,
  })
  for (const p of [
    { tenant: 'tenant5', booth: 'A1', usaha: 'Thai Tea Putri', kategori: 'Minuman', status: 'awaiting_refund', refund: true },
    { tenant: 'tenant6', booth: 'A2', usaha: 'Kopi Fajar', kategori: 'Minuman', status: 'refunded', refund: true },
    { tenant: 'tenant9', booth: 'B1', usaha: 'Pisang Nugget Nadia', kategori: 'Makanan', status: 'cancelled', alasanBatal: 'Acara dibatalkan' },
  ]) {
    await buatPengajuan(id, ramadan, { deskripsi: `Usaha ${p.kategori.toLowerCase()} milik mahasiswa.`, ...p })
  }

  console.log('4/4 Selesai\n')
  console.log('Akun demo (password = SEED_PASSWORD):')
  for (const k2 of Object.keys(AKUN)) console.log(`  ${k2.padEnd(11)} ${email(k2)}`)
  console.log(`\nAcara utama: /acara/demo-bazar-kampus-2027`)
  console.log(`Pengajuan Es Kopi Rindu (Terkonfirmasi): ${bazarApps.tenant1}`)
  console.log(`Pengajuan Rajut Maya (Sedang Diverifikasi): ${bazarApps.tenant3}`)
}

main().catch((e) => {
  console.error('\nSeed gagal:', e.message)
  process.exit(1)
})