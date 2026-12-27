// Ambil `data` dari hasil query di getServerSideProps, atau lempar galat supaya
// Next menampilkan pages/_error.js. Tanpa ini, database yang bermasalah terlihat
// seperti "tidak ditemukan" atau "belum ada data".
export function dataWajib({ data, error }, apa) {
  if (!error) return data
  if (error.code === '22P02') return null // id di URL bukan UUID, berarti memang tidak ada
  throw new Error(`Gagal memuat ${apa}: ${error.message}`)
}
