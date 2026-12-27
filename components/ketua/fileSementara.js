import { linkSementara } from '@/lib/storage';

// Panggil LANGSUNG dari onClick, sebelum `await` apa pun: tab dibuka lebih dulu
// supaya tidak dianggap pop-up, lalu diisi setelah tautan 60 detik jadi.
export async function bukaFileSementara(supabase, bucket, path, { onGalat } = {}) {
  const tab = window.open('', '_blank');
  try {
    if (!tab) {
      throw new Error('Tab baru belum bisa dibuka. Izinkan pop-up untuk situs ini.');
    }
    tab.opener = null;
    tab.location.href = await linkSementara(supabase, bucket, path, 60);
  } catch (err) {
    tab?.close();
    onGalat?.(err);
  }
}
