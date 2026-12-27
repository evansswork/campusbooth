// Helper notifikasi tenant dari data nyata (applications, payment_proofs, event_members, events).
// Dipakai oleh dropdown notifikasi di navbar (D21) dan halaman /notifikasi (M08).
import { rupiah, tanggalJamPendek, tanggalPendek } from './format'

const KUNCI_BACA = 'cb_notif_dibaca_v1'

export function ambilNotifDibaca() {
  if (typeof window === 'undefined') return {}
  try {
    return JSON.parse(window.localStorage.getItem(KUNCI_BACA) || '{}') || {}
  } catch {
    return {}
  }
}

export function simpanNotifDibaca(peta) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(KUNCI_BACA, JSON.stringify(peta))
  } catch {}
}

export function susunNotifikasi({ applications = [], memberships = [] }) {
  const items = []

  for (const app of applications) {
    const ev = Array.isArray(app.events) ? app.events[0] : app.events
    const booth = Array.isArray(app.booths) ? app.booths[0] : app.booths
    const kode = booth?.code || 'Booth'
    const namaAcara = ev?.name || 'Acara'
    const proofs = [...(app.payment_proofs || [])].sort(
      (a, b) => new Date(b.uploaded_at) - new Date(a.uploaded_at)
    )
    const buktiTerakhir = proofs[0]

    if (app.status === 'awaiting_payment') {
      if (buktiTerakhir?.status === 'rejected') {
        items.push({
          id: `proof-rej-${buktiTerakhir.id}`,
          tone: 'danger',
          title: `Bukti transfer ${kode} ditolak`,
          body: `${buktiTerakhir.rejected_reason || 'Periksa kembali bukti transfer.'}${buktiTerakhir.resubmit_deadline ? ` Unggah ulang sebelum ${tanggalJamPendek(buktiTerakhir.resubmit_deadline)}.` : ''}`,
          time: buktiTerakhir.reviewed_at || buktiTerakhir.uploaded_at || app.updated_at,
          href: `/pengajuan/${app.id}/bayar`,
          cta: 'Unggah bukti baru',
        })
      } else {
        items.push({
          id: `app-approved-${app.id}`,
          tone: 'tersedia',
          title: `Proposal ${kode} disetujui`,
          body: `Bayar ${rupiah(app.amount ?? app.price_snapshot)}${app.payment_deadline ? ` sebelum ${tanggalJamPendek(app.payment_deadline)}` : ''} untuk ${namaAcara}.`,
          time: app.decided_at || app.updated_at || app.created_at,
          href: `/pengajuan/${app.id}/bayar`,
          cta: 'Bayar sekarang',
        })
      }
    } else if (app.status === 'payment_review') {
      items.push({
        id: `app-payrev-${app.id}`,
        tone: 'info',
        title: `Bukti bayar ${kode} sedang diperiksa`,
        body: `Panitia ${namaAcara} sedang memverifikasi bukti transfermu.`,
        time: buktiTerakhir?.uploaded_at || app.updated_at,
        href: '/pengajuan',
      })
    } else if (app.status === 'confirmed') {
      const desain = Array.isArray(app.booth_designs) ? app.booth_designs[0] : app.booth_designs
      const fb = Array.isArray(app.event_feedback) ? app.event_feedback[0] : app.event_feedback
      if (desain?.reset_at) {
        items.push({
          id: `desain-reset-${app.id}-${desain.reset_at}`,
          tone: 'danger',
          title: `Tampilan booth ${kode} direset Ketua`,
          body: `Alasan: ${desain.reset_reason || 'Perlu disesuaikan.'}`,
          time: desain.reset_at,
          href: `/pengajuan/${app.id}/kustomisasi`,
          cta: 'Atur tampilan',
        })
      }
      if (ev?.status === 'finished' && !fb) {
        items.push({
          id: `fb-due-${app.id}`,
          tone: 'gold',
          title: `Bagaimana ${namaAcara}?`,
          body: `Acara sudah selesai. Bagikan penilaianmu untuk booth ${kode}.`,
          time: app.updated_at || app.verified_at,
          href: `/pengajuan/${app.id}/feedback`,
          cta: 'Beri feedback',
        })
      }
      items.push({
        id: `app-conf-${app.id}`,
        tone: 'tersedia',
        title: `Booth ${kode} resmi milik ${app.business_name}`,
        body: `Surat konfirmasi ${app.reservation_number || ''} untuk ${namaAcara} sudah diterbitkan.`,
        time: app.verified_at || app.updated_at,
        href: `/pengajuan/${app.id}/surat`,
        cta: 'Lihat surat',
      })
    } else if (app.status === 'awaiting_refund') {
      items.push({
        id: `app-refund-${app.id}`,
        tone: 'dipesan',
        title: `${namaAcara} dibatalkan · Menunggu Refund`,
        body: app.refund_bank
          ? `Rekening ${app.refund_bank} sudah diterima. Panitia sedang memproses transfer.`
          : `Isi rekening tujuan agar dana ${rupiah(app.amount ?? app.price_snapshot)} dapat dikembalikan penuh.`,
        time: app.updated_at,
        href: `/pengajuan/${app.id}/refund`,
        cta: app.refund_bank ? 'Cek status' : 'Isi rekening',
      })
    } else if (app.status === 'refunded') {
      items.push({
        id: `app-refunded-${app.id}`,
        tone: 'tersedia',
        title: `Refund ${rupiah(app.amount ?? app.price_snapshot)} sudah ditransfer`,
        body: `Pengembalian dana booth ${kode} (${namaAcara}) telah selesai.`,
        time: app.refunded_at || app.updated_at,
        href: `/pengajuan/${app.id}/refund`,
      })
    } else if (app.status === 'rejected') {
      items.push({
        id: `app-rej-${app.id}`,
        tone: 'danger',
        title: `Pengajuan booth ${kode} ditolak`,
        body: app.rejected_reason ? `Alasan: ${app.rejected_reason}` : `${namaAcara}`,
        time: app.decided_at || app.updated_at,
        href: '/pengajuan',
      })
    } else if (app.status === 'cancelled') {
      items.push({
        id: `app-cancel-${app.id}`,
        tone: 'danger',
        title: `Reservasi booth ${kode} dibatalkan`,
        body: app.cancel_reason || `${namaAcara}`,
        time: app.updated_at,
        href: '/pengajuan',
      })
    } else if (app.status === 'resigned') {
      items.push({
        id: `app-resigned-${app.id}`,
        tone: 'danger',
        title: `Kamu ditandai mundur dari booth ${kode}`,
        body: `Ketua ${namaAcara} mencatat pengunduran dirimu.${app.cancel_reason ? ` Alasan: ${app.cancel_reason}.` : ''} Hubungi panitia bila ini keliru.`,
        time: app.updated_at,
        href: '/pengajuan',
        cta: 'Lihat pengajuan',
      })
    } else if (app.status === 'submitted') {
      items.push({
        id: `app-sub-${app.id}`,
        tone: 'info',
        title: `Proposal booth ${kode} terkirim`,
        body: `Menunggu tinjauan Ketua ${namaAcara}.`,
        time: app.created_at,
        href: '/pengajuan',
      })
    }
  }

  for (const m of memberships) {
    const ev = Array.isArray(m.events) ? m.events[0] : m.events
    if (!ev) continue
    const izin = m.role === 'ketua'
      ? 'Ketua Acara'
      : [m.can_edit_map && 'edit denah', m.can_verify_payment && 'verifikasi pembayaran'].filter(Boolean).join(' & ') || 'anggota panitia'
    items.push({
      id: `mem-${m.event_id}-${m.role}`,
      tone: 'info',
      title: m.role === 'ketua' ? `Kamu Ketua Acara ${ev.name}` : `Kamu ditambahkan sebagai panitia ${ev.name}`,
      body: `Izin: ${izin}. Buka acara atau kelola sesuai peranmu.`,
      time: m.created_at,
      href: ev.status !== 'draft' ? `/acara/${ev.slug}` : '/profil',
    })
  }

  return items.sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0))
}

export function labelWaktuRelatif(iso) {
  if (!iso) return ''
  const selisih = Date.now() - new Date(iso).getTime()
  if (selisih < 60_000) return 'Baru saja'
  if (selisih < 3_600_000) return `${Math.floor(selisih / 60_000)} mnt`
  if (selisih < 86_400_000) return `${Math.floor(selisih / 3_600_000)} jam`
  if (selisih < 172_800_000) return 'Kemarin'
  return tanggalPendek(iso)
}
