// ROUTE TES (404 di production). Mengunggah PDF kecil ke bucket privat `proposal`,
// lalu membuat link sementara 60 detik. ?hapus=1 untuk menghapus file tes.
import { createAdminClient } from '@/lib/supabase/admin'
import { BUCKET, pathFile, linkSementara } from '@/lib/storage'

const PATH_TES = pathFile('00000000-tes', '00000000-tes', 'proposal-tes.pdf')

const PDF_KECIL = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
  '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 120]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'
)

export default async function handler(req, res) {
  if (process.env.NODE_ENV === 'production') return res.status(404).end()
  const admin = createAdminClient()

  if (req.query.hapus) {
    const { error } = await admin.storage.from(BUCKET.PROPOSAL).remove([PATH_TES])
    return res.status(200).json({ dihapus: !error, error: error?.message ?? null })
  }

  const { error } = await admin.storage
    .from(BUCKET.PROPOSAL)
    .upload(PATH_TES, PDF_KECIL, { contentType: 'application/pdf', upsert: true })
  if (error) return res.status(500).json({ tahap: 'unggah', error: error.message })

  try {
    const link = await linkSementara(admin, BUCKET.PROPOSAL, PATH_TES, 60)
    return res.status(200).json({ path: PATH_TES, berlaku_detik: 60, link })
  } catch (e) {
    return res.status(500).json({ tahap: 'link', error: e.message })
  }
}
