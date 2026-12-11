# Kontrak Data CampusBooth

> **Status: BERLAKU (11 Des 2026).** Semua tabel, RPC, policy, dan route di dokumen ini sudah ada di database dan repo.
> Perubahan berikutnya hanya lewat diskusi bersama, sesuai Doc bagian 8.
> Acuan utama: Doc capstone CampusBooth (versi terbaru).

Bagian 1–8 adalah bagian **Evan (BE 2)**: profil, peran, panitia, kontak acara, file/Storage, surat konfirmasi, feedback, dan laporan lintas acara. Bagian 9 adalah **tabel inti milik Allan (BE 1)**: acara, booth, pengajuan, pembayaran, kustomisasi, evaluasi, pembatasan, serta daftar RPC perubahan status.

---

## 0. Konvensi

| Hal | Kesepakatan |
|---|---|
| Nama tabel dan kolom | Bahasa Inggris, `snake_case`, tabel jamak (`events`, `event_members`) |
| Primary key | `id uuid default gen_random_uuid()` |
| Waktu | `timestamptz`, kolom `created_at default now()` |
| Fungsi pembantu RLS | Di schema `private` (tidak terekspos ke API), `security definer`, `stable` |
| Fungsi yang dipanggil FE (RPC) | Di schema `public`, wajib cek `auth.uid()` di dalam fungsi, `revoke execute ... from anon` jika tidak untuk publik |
| Perubahan skema | Lewat file migrasi di `supabase/migrations`, bukan klik di dashboard |
| RLS | Aktif di semua tabel `public` (sudah otomatis dari pengaturan project) |

---

## 1. Profil dan peran (fitur 1, 2)

### Tabel `profiles`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | `references auth.users(id) on delete cascade` |
| `full_name` | text not null | Nama tampil |
| `phone_wa` | text | Nomor WhatsApp (opsional) |
| `created_at` | timestamptz | |

- Baris profil dibuat otomatis oleh trigger saat akun baru mendaftar (`auth.users` insert). **Pemilik: Evan.**
- Policy: user membaca dan mengubah profilnya sendiri. Panitia acara boleh membaca profil tenant yang mengajukan ke acaranya (policy ditulis Allan memakai `is_ketua`/`punya_izin`).

### Superadmin dan akses Ketua
- **Superadmin** ditandai di `auth.users.raw_app_meta_data`: `{"role": "superadmin"}`. Tanda ini diisi lewat SQL atau dashboard, bukan dari aplikasi. Tidak memakai `user_metadata`, karena kolom itu bisa diubah sendiri oleh user.
- **Akses Ketua (fitur 2), sudah diputuskan:** Superadmin menunjuk akun sebagai Ketua dengan memberi tanda `{"can_chair": true}` di `app_metadata`. Akun bertanda itu boleh membuat acara (fitur 4), dan pembuat acara otomatis tercatat sebagai `ketua` acara tersebut di `event_members`.
- Fungsi pembantu (**pemilik: Evan**):
  - `private.is_superadmin() returns boolean`
  - `private.can_chair() returns boolean`
- RPC Superadmin (**pemilik: Evan**): `public.grant_chair(p_email text, p_grant boolean)`. Hanya bisa dipanggil Superadmin.

---

## 2. Panitia dan izin (fitur 3)

### Tabel `event_members`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `event_id` | uuid | FK `events(id) on delete cascade` |
| `user_id` | uuid | FK `profiles(id) on delete cascade` |
| `role` | text | `check (role in ('ketua','panitia'))` |
| `can_edit_map` | boolean default false | Izin edit denah |
| `can_verify_payment` | boolean default false | Izin verifikasi pembayaran |
| `added_by` | uuid | FK `profiles(id)` |
| `created_at` | timestamptz | |

- Primary key: `(event_id, user_id)`.
- Satu Ketua per acara: `create unique index one_chair_per_event on event_members(event_id) where role = 'ketua';`
- Ketua otomatis bernilai `true` di kedua izin.

### Fungsi pembantu RLS (pemilik: Allan, signature disepakati di sini)
- `private.is_ketua(p_event_id uuid) returns boolean`
- `private.punya_izin(p_event_id uuid, p_izin text) returns boolean`, dengan `p_izin in ('edit_denah','verifikasi')`
- `private.is_panitia(p_event_id uuid) returns boolean`: anggota apa pun, dipakai untuk larangan panitia mengajukan booth.

### RPC (pemilik: Evan)
- `public.add_committee_member(p_event_id uuid, p_email text, p_can_edit_map boolean, p_can_verify boolean)`
  - Pemanggil harus `is_ketua(p_event_id)`.
  - Mencari akun **terdaftar** berdasarkan email di sisi server. Browser tidak pernah membaca `auth.users`.
  - Gagal jika email tidak terdaftar, sudah menjadi anggota, atau tenant itu punya pengajuan aktif di acara ini.
- `public.update_committee_permissions(p_event_id, p_user_id, p_can_edit_map, p_can_verify)`
- `public.remove_committee_member(p_event_id, p_user_id)`: Ketua tidak bisa menghapus dirinya sendiri.

---

## 3. Kontak resmi acara (fitur 5)

Kolom di tabel `events` (tabel milik Allan, kolom ini diisi oleh Evan):

| Kolom | Tipe |
|---|---|
| `contact_name` | text |
| `contact_whatsapp` | text |
| `contact_email` | text |
| `service_hours` | text (contoh: "Senin–Jumat, 09.00–17.00") |

- Boleh dibaca publik selama acara berstatus terbit, mengikuti policy baca `events` milik Allan.
- Hanya Ketua yang boleh mengubah kolom ini.

---

## 3b. Tanda tangan & cap surat (fitur tambahan, disepakati 11 Des)

Ketua mengunggah tanda tangan dan cap di pengaturan acara. Surat PDF memakai keduanya. Kalau belum diunggah, surat tetap terbit dengan **cap buatan sistem** dan tanpa gambar tanda tangan.

Kolom di tabel `events` (tabel milik Allan, kolom ini dipakai Evan di route PDF):

| Kolom | Tipe | Keterangan |
|---|---|---|
| `signer_name` | text | Nama penandatangan, contoh "Dimas Prasetyo" |
| `signer_title` | text | Jabatan, contoh "Ketua Panitia, Bazar Kampus 2026" |
| `signature_path` | text | Path di bucket `dokumen-acara`: `{event_id}/ttd.png` |
| `stamp_path` | text | Path di bucket `dokumen-acara`: `{event_id}/cap.png` |

- Hanya Ketua yang boleh mengubah keempat kolom ini.
- Layar unggah: bagian pengaturan acara (K02), dikerjakan **Axel**. Format PNG latar transparan, maksimal 1 MB.
- Gambar **tidak pernah** dikirim ke browser. Hanya route PDF di server yang membacanya dengan secret key.

---

## 4. File dan Storage

### Bucket
| Bucket | Akses | Batas ukuran | Tipe file | Path |
|---|---|---|---|---|
| `denah` | publik | 10 MB | image/png, image/jpeg | `{event_id}/denah-{timestamp}.{ext}` |
| `booth-assets` | publik | 1 MB | image/png, image/jpeg | `{event_id}/{application_id}/logo-{timestamp}.{ext}` |
| `proposal` | privat | 5 MB | application/pdf | `{event_id}/{tenant_id}/proposal-{timestamp}.pdf` (application_id belum ada saat unggah) |
| `bukti-bayar` | privat | 5 MB | image/png, image/jpeg, application/pdf | `{event_id}/{application_id}/bukti-{timestamp}.{ext}` |
| `bukti-refund` | privat | 5 MB | image/png, image/jpeg, application/pdf | `{event_id}/{application_id}/refund-{timestamp}.{ext}` |
| `dokumen-acara` | privat | 1 MB | image/png, image/jpeg | `{event_id}/ttd.png`, `{event_id}/cap.png` |

- Batas ukuran dan tipe file diatur **di bucket**, tidak hanya divalidasi di client.
- Policy membaca folder dari path: folder 1 = `event_id`, folder 2 = `tenant_id` (proposal) atau `application_id` (lainnya).
- **Pakai `PATH` dari `lib/storage.js`** saat unggah. Path yang salah ditolak dua kali: oleh policy Storage, lalu oleh trigger database saat path disimpan lewat RPC (contoh: path proposal milik tenant lain).
- File privat dibuka lewat **signed URL** (berlaku 60 detik).
- Unggah ulang (bukti bayar ditolak) memakai nama file baru per unggahan, supaya tidak perlu izin UPDATE dan riwayat bukti tetap ada.

### Siapa boleh apa
| Bucket | Tulis | Baca |
|---|---|---|
| `denah` | Ketua / panitia edit denah, **hanya saat acara Draf** | semua orang |
| `booth-assets` | tenant pemilik reservasi terkonfirmasi, sampai H-1; Ketua boleh menghapus (reset desain) | semua orang |
| `proposal` | tenant ke folder `tenant_id` miliknya, saat acara Terbit | tenant pemilik, Ketua, Superadmin |
| `bukti-bayar` | tenant pemilik, saat status Menunggu Pembayaran | tenant pemilik, Ketua, panitia verifikasi, Superadmin |
| `bukti-refund` | Ketua, saat status Menunggu Refund | tenant pemilik, Ketua, Superadmin |
| `dokumen-acara` | Ketua (`ttd.png` / `cap.png` saja, boleh upsert) | Ketua; route PDF memakai secret key |

### Kolom path yang dibutuhkan Evan di tabel milik Allan
| Tabel | Kolom |
|---|---|
| `events` | `map_image_path text`, `map_width_px int`, `map_height_px int` |
| `applications` | `proposal_path text` |
| `payment_proofs` (tabel terpisah, riwayat unggah ulang tersimpan) | `id`, `application_id`, `file_path`, `uploaded_at`, `status` (`pending`/`accepted`/`rejected`), `rejected_reason`, `resubmit_deadline`, `reviewed_by` |
| `applications` | `refund_proof_path text`, `refund_bank text`, `refund_account_no text`, `refund_account_name text` (diisi hanya saat acara dibatalkan) |
| `booth_designs` | `logo_path text` |

---

## 5. Surat Konfirmasi Reservasi Booth (fitur 16)

### Data yang dibutuhkan dari tabel milik Allan
- `applications.reservation_number text unique`: dibuat saat pembayaran diverifikasi, nomornya diambil dari sequence Postgres supaya tidak pernah dobel. Format: `CB-{tahun}-{6 digit}`, contoh `CB-2026-000123`.
- `applications.amount`: nominal yang disalin ke tagihan.
- `applications.verified_at timestamptz`
- Data acara, booth, nama usaha, dan kontak panitia.

### API routes (pemilik: Evan)
| Route | Fungsi | Siapa boleh |
|---|---|---|
| `POST /api/payments/[applicationId]/verify` | Memanggil RPC `verify_payment` milik Allan dengan sesi pemanggil. Jika berhasil, membuat PDF dan mengirim email lewat Gmail SMTP (Nodemailer). | Ketua / panitia berizin verifikasi (dicek oleh RPC Allan) |
| `GET /api/letters/[applicationId]` | Membuat PDF dengan `@react-pdf/renderer` saat diunduh | Tenant pemilik, Ketua, panitia verifikasi, Superadmin |
| `POST /api/letters/[applicationId]/resend` | Kirim ulang email surat | Tenant pemilik, Ketua, panitia verifikasi, Superadmin |

- Tombol verifikasi di dashboard (Axel) memanggil `POST /api/payments/[applicationId]/verify`, bukan RPC langsung, supaya email terkirim dalam alur yang sama.
- Jika email gagal terkirim, verifikasi **tetap berhasil**. Status email dicatat dan bisa dikirim ulang.

### Halaman verifikasi surat (publik)
- RPC `public.verify_letter(p_number text)` (**pemilik: Evan**, boleh dipanggil pengunjung) mengembalikan 0 atau 1 baris: `reservation_number`, `is_valid` (true jika Terkonfirmasi dan acara Terbit/Selesai), `status`, `event_name`, `event_status`, `start_date`, `end_date`, `location`, `booth_code`, `business_name`, `verified_at`.
- Huruf kecil dan spasi di nomor tetap ditemukan. 0 baris = tampilkan "Surat tidak ditemukan".
- **Tidak** mengembalikan nominal, email, nomor WA, atau data pribadi lain.
- Halaman `/verifikasi/[nomor]` dibuat Valen.

---

## 6. Feedback acara (fitur 17)

### Tabel `event_feedback`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | |
| `application_id` | uuid unique | FK `applications(id)`; satu feedback per booth |
| `crowd_rating` | smallint | `check (between 1 and 5)`: keramaian sekitar booth |
| `location_rating` | smallint | 1–5: kesesuaian lokasi dan fasilitas |
| `management_rating` | smallint | 1–5: kepuasan pengelolaan acara |
| `suggestion` | text | Saran |
| `created_at` | timestamptz | |

- Ada kolom tambahan `event_id` (diisi otomatis) supaya mudah difilter per acara.
- Kirim lewat RPC `submit_event_feedback(p_application_id, p_crowd_rating, p_location_rating, p_management_rating, p_suggestion)`: hanya tenant pemilik reservasi **Terkonfirmasi**, acara **Selesai**, sekali per booth. Insert langsung ke tabel ditolak.
- Baca tabel: tenant pemilik, Ketua acara itu, Superadmin.
- Ringkasan untuk Ketua lewat RPC `event_feedback_summary(p_event_id)`: `confirmed_tenants`, `responses`, `avg_crowd`, `avg_location`, `avg_management`, `avg_overall`.

---

## 7. Laporan lintas acara (fitur 19, bagian Superadmin)

Pembatasan pengajuan **di acara sendiri** milik Allan. Bagian Evan adalah laporan yang diteruskan ke Superadmin.

### Tabel `cross_event_reports`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | |
| `tenant_id` | uuid | FK `profiles(id)` |
| `source_event_id` | uuid | FK `events(id)` |
| `reported_by` | uuid | Ketua pelapor |
| `reason` | text not null | |
| `status` | text | `check (status in ('menunggu','terverifikasi','ditolak'))` |
| `reviewed_by` | uuid | Superadmin |
| `reviewed_at` | timestamptz | |
| `created_at` | timestamptz | |

- Ada kolom tambahan `review_note` (catatan Superadmin). Satu laporan per tenant per acara.
- Ketua melapor lewat RPC `report_tenant(p_event_id, p_tenant_id, p_reason)` (tenant harus pernah mengajukan di acara itu, alasan minimal 10 karakter).
- Superadmin meninjau lewat RPC `review_report(p_report_id, p_status, p_note)`, status `terverifikasi` atau `ditolak`.
- Baca tabel: Superadmin (semua) dan Ketua acara asal. Tenant tidak bisa melihat laporan.
- Halaman review pengajuan (Allan/Axel) memanggil RPC `tenant_review_flags(p_event_id)` → `tenant_id`, `needs_review`, `verified_reports`.
- Penanda **Perlu Ditinjau** tidak disimpan. Penanda ini muncul jika tenant punya minimal satu laporan `terverifikasi`, lewat fungsi `private.needs_review(p_tenant_id uuid) returns boolean`, yang dipakai Allan di halaman review.

---

## 7b. Daftar akun untuk Superadmin (layar S01)

- RPC `admin_list_accounts(p_search, p_limit, p_offset)` (hanya Superadmin): `user_id`, `email`, `full_name`, `phone_wa`, `can_chair`, `is_superadmin`, `verified_reports`, `created_at`. Cari berdasarkan email atau nama.
- Tombol "Jadikan Ketua" / "Cabut" memanggil `grant_chair(p_email, p_grant)`.

---

## 7c. API route surat (sudah jadi)

| Route | Hasil |
|---|---|
| `POST /api/payments/[applicationId]/verify` | `{ pengajuan, email: { terkirim, ke? , alasan? } }`. Error RPC: 401 belum login, 403 tidak berizin, 404 tidak ada, 400 status salah |
| `GET /api/letters/[applicationId]` | PDF (inline). Tambah `?unduh=1` untuk unduh. 409 jika belum Terkonfirmasi |
| `POST /api/letters/[applicationId]/resend` | `{ terkirim, ke }`. 429 jika dikirim kurang dari 2 menit yang lalu |

---

## 7d. Data demo

`node --env-file=.env.local scripts/seed-demo.mjs` (butuh `SEED_PASSWORD` di `.env.local`, minta ke Evan). Akun: `campusbooth.business+<peran>@gmail.com` dengan peran `superadmin`, `ketua`, `panitia1` (verifikasi), `panitia2` (edit denah), `tenant1`–`tenant9`. Acara: `demo-bazar-kampus-2027` (Terbit), `demo-festival-seni-2027` (Draf), `demo-pekan-kuliner-2026` (Selesai), `demo-bazar-ramadan-2027` (Dibatalkan). Nomor reservasi demo mulai `CB-2026-900001` supaya tidak bentrok dengan nomor asli.

---

## 8. Environment variable

| Nama | Di mana | Isi |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel + `.env.local` semua anggota | URL project |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel + `.env.local` semua anggota | publishable key |
| `SUPABASE_SECRET_KEY` | Vercel + `.env.local` BE saja | secret key, **hanya** dipakai di API routes |
| `GMAIL_USER` | Vercel + `.env.local` BE saja | alamat Gmail pengirim |
| `GMAIL_APP_PASSWORD` | Vercel + `.env.local` BE saja | App Password Gmail |
| `NEXT_PUBLIC_SITE_URL` | Vercel (Config, bukan Secret) + `.env.local` | alamat web untuk tautan verifikasi di surat. Lokal: `http://localhost:3000` |
| `SEED_PASSWORD` | `.env.local` saja, **jangan** di Vercel/repo | password semua akun demo |

---

## 9. Tabel inti milik Allan

Tabel bertanda **E** dibuat Evan, bertanda **A** dibuat Allan.

| Tabel | Isi | Fitur | Pembuat |
|---|---|---|---|
| `profiles` | Data akun: nama, WA | 1 | E |
| `events` | Acara, jadwal, periode pengajuan, instruksi bayar, kontak, status, denah | 4, 5, 7, 14 | A (kolom kontak dan denah oleh E) |
| `event_members` | Ketua dan panitia per acara, beserta izinnya | 2, 3 | E |
| `booths` | Booth di denah | 6, 7 | A |
| `applications` | Pengajuan sampai reservasi dan refund | 9–16 | A |
| `payment_proofs` | Riwayat unggah bukti bayar | 12 | A |
| `booth_designs` | Kustomisasi booth | 20 | A |
| `event_feedback` | Feedback tenant setelah acara | 17 | E |
| `tenant_evaluations` | Evaluasi internal Ketua terhadap tenant | 18 | A |
| `event_restrictions` | Tenant yang dibatasi mengajukan di satu acara | 19 | A |
| `cross_event_reports` | Laporan yang diteruskan ke Superadmin | 19 | E |

### 9.1 Enum
```sql
create type event_status as enum ('draft','published','finished','cancelled');
create type application_status as enum (
  'submitted',        -- Menunggu Review
  'rejected',         -- Ditolak
  'withdrawn',        -- Ditarik
  'awaiting_payment', -- Menunggu Pembayaran
  'payment_review',   -- Pembayaran Sedang Diverifikasi
  'confirmed',        -- Reservasi Terkonfirmasi
  'cancelled',        -- Dibatalkan
  'resigned',         -- Mengundurkan Diri
  'awaiting_refund',  -- Menunggu Refund
  'refunded'          -- Refund Selesai
);
create type proof_status as enum ('pending','accepted','rejected');
```

### 9.2 `events`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | |
| `slug` | text unique | Untuk URL `/acara/[slug]` |
| `name` | text not null | |
| `description` | text | |
| `location` | text not null | |
| `start_date`, `end_date` | date not null | Hari acara. H-1 = `start_date - 1` |
| `registration_opens_at`, `registration_closes_at` | timestamptz not null | Periode pengajuan |
| `payment_bank`, `payment_account_no`, `payment_account_name` | text | Rekening tujuan transfer |
| `payment_instructions` | text | Instruksi tambahan |
| `contact_name`, `contact_whatsapp`, `contact_email`, `service_hours` | text | Kontak resmi (bagian 3) |
| `map_image_path` | text | Gambar denah (bucket `denah`) |
| `map_width_px`, `map_height_px` | int | Ukuran asli gambar, untuk `aspect-ratio` |
| `area_width_m`, `area_length_m` | numeric(6,2) | Ukuran asli lahan, contoh 40 × 25 |
| `map_version` | int default 1 | Naik setiap denah disimpan, mencegah saling menimpa |
| `status` | event_status default `draft` | |
| `first_published_at` | timestamptz | Diisi saat pertama terbit. Sejak ini **harga terkunci** |
| `first_approved_at` | timestamptz | Diisi saat persetujuan pertama. Sejak ini **denah terkunci** |
| `cancelled_reason`, `cancelled_at` | text, timestamptz | Fitur 14 |
| `created_by` | uuid | Ketua pembuat |
| `created_at`, `updated_at` | timestamptz | |

### 9.3 `booths`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | |
| `event_id` | uuid | FK `events(id) on delete cascade` |
| `code` | text not null | `unique (event_id, code)`, contoh A2 |
| `x_pct`, `y_pct`, `w_pct`, `h_pct` | numeric(6,3) | Posisi dan ukuran dalam persen terhadap gambar (0–100) |
| `price` | int not null | Rupiah, `check (price >= 0)`. Tidak bisa diubah jika `events.first_published_at` terisi |
| `facilities` | text[] default '{}' | Contoh `{listrik,meja,dekat_panggung}` |
| `created_at`, `updated_at` | timestamptz | |

- Ukuran fisik (meter) **dihitung**: `w_pct/100 × area_width_m`, `h_pct/100 × area_length_m`.
- Booth yang pernah diajukan tidak bisa dihapus: FK dari `applications` memakai `on delete restrict`.

### 9.4 `applications`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | |
| `event_id` | uuid | FK `events(id)` |
| `booth_id` | uuid | FK `booths(id) on delete restrict` |
| `tenant_id` | uuid | FK `profiles(id)` |
| `business_name`, `category`, `description` | text not null | Isian form pengajuan |
| `proposal_path` | text not null | Bucket `proposal` |
| `price_snapshot` | int not null | Harga booth disalin saat dikirim |
| `status` | application_status default `submitted` | Hanya berubah lewat RPC |
| `rejected_reason` | text | |
| `decided_by`, `decided_at` | uuid, timestamptz | Setujui/tolak |
| `amount` | int | Nominal tagihan, disalin dari `price_snapshot` saat disetujui |
| `payment_deadline` | timestamptz | 2 × 24 jam sejak disetujui, atau H-1 23.59 untuk booth yang dibuka lagi (mana yang lebih dulu) |
| `verified_by`, `verified_at` | uuid, timestamptz | |
| `reservation_number` | text unique | `CB-2026-000123` |
| `letter_emailed_at` | timestamptz | Null jika email belum/gagal terkirim |
| `closes_booth` | boolean default false | True jika mundur mulai H-1, atau batal karena tenggat booth yang dibuka lagi. Membuat booth **Ditutup** |
| `cancel_reason` | text | |
| `refund_bank`, `refund_account_no`, `refund_account_name` | text | Diisi tenant hanya saat `awaiting_refund` |
| `refund_proof_path`, `refunded_at` | text, timestamptz | |
| `created_at`, `updated_at` | timestamptz | |

```sql
-- satu booth hanya punya satu reservasi hidup
create unique index one_live_per_booth on applications(booth_id)
  where status in ('awaiting_payment','payment_review','confirmed');
-- satu pengajuan aktif per tenant per acara
create unique index one_active_per_tenant on applications(event_id, tenant_id)
  where status in ('submitted','awaiting_payment','payment_review','confirmed');
```

### 9.5 `payment_proofs`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | |
| `application_id` | uuid | FK `applications(id) on delete cascade` |
| `file_path` | text not null | Bucket `bukti-bayar` |
| `uploaded_at` | timestamptz default now() | |
| `status` | proof_status default `pending` | |
| `rejected_reason` | text | Wajib jika ditolak |
| `resubmit_deadline` | timestamptz | Ditetapkan saat menolak |
| `reviewed_by`, `reviewed_at` | uuid, timestamptz | |

### 9.6 `booth_designs`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `application_id` | uuid PK | FK `applications(id) on delete cascade`, hanya untuk status `confirmed` |
| `template` | text | `check (template in ('tenda','meja','gerobak'))` |
| `color` | text | Kunci warna dari palet, bukan hex bebas |
| `logo_path` | text | Bucket `booth-assets`, maks 1 MB |
| `sign_text` | text | `check (char_length(sign_text) <= 30)` |
| `reset_by`, `reset_reason`, `reset_at` | uuid, text, timestamptz | Moderasi Ketua |
| `updated_at` | timestamptz | Hanya bisa diubah sampai H-1 |

### 9.7 `tenant_evaluations`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid PK | |
| `application_id` | uuid unique | FK `applications(id)` |
| `attendance` | text | `check (attendance in ('hadir','terlambat','tidak_hadir'))` |
| `cleanliness`, `compliance` | text | `check (... in ('baik','cukup','kurang'))` |
| `incident`, `follow_up` | text | |
| `evaluated_by`, `created_at` | uuid, timestamptz | |

Riwayat tenant ditelusuri lewat `applications.tenant_id`, jadi tetap ketemu walaupun tenant memilih booth lain di acara berikutnya.

### 9.8 `event_restrictions`
| Kolom | Tipe | Keterangan |
|---|---|---|
| `event_id` | uuid | FK `events(id) on delete cascade` |
| `tenant_id` | uuid | FK `profiles(id)` |
| `reason` | text not null | Wajib |
| `restricted_by`, `created_at` | uuid, timestamptz | |

Primary key `(event_id, tenant_id)`.

### 9.9 View publik status booth
`public_booth_status` (`booth_id`, `event_id`, `code`, posisi, ukuran, `price`, `facilities`, `status`, `business_name`):

| Status | Kondisi |
|---|---|
| `filled` (Terisi) | Ada pengajuan `confirmed` |
| `booked` (Dipesan) | Ada pengajuan `awaiting_payment` atau `payment_review` |
| `closed` (Ditutup) | Ada pengajuan dengan `closes_booth = true` dan tidak ada reservasi hidup |
| `available` (Tersedia) | Selain itu |

- `business_name` hanya diisi jika `filled`. Kolom lain dari `applications` tidak pernah keluar ke publik.
- Hanya menampilkan acara berstatus `published`, `finished`, atau `cancelled` (pengunjung melihat banner Dibatalkan).

### 9.10 RPC perubahan status (pemilik: Allan)
Semua memeriksa peran pemanggil dan status saat ini, berjalan dalam satu transaksi, dan menolak dengan pesan yang jelas.

| RPC | Siapa | Efek |
|---|---|---|
| `create_event(...)` | `can_chair` | Membuat acara + baris `ketua` di `event_members` |
| `save_map(p_event_id, p_expected_version, p_booths jsonb)` | Ketua / izin edit denah | Simpan booth. Tolak jika versi berubah, jika harga diubah setelah terbit, atau jika booth yang diajukan dipindah/diubah/dihapus |
| `publish_event(p_event_id)` | Ketua | Validasi: minimal 1 booth, kode unik, posisi valid. Isi `first_published_at` |
| `revert_to_draft(p_event_id)` | Ketua | Hanya jika `first_approved_at` kosong |
| `submit_application(...)` | Tenant | Cek: bukan panitia, tidak dibatasi, pendaftaran buka (atau booth dibuka lagi sampai H-2 23.59), booth tersedia. Salin harga |
| `withdraw_application(p_id)` | Tenant pemilik | Hanya dari `submitted` |
| `approve_application(p_id)` | Ketua | → `awaiting_payment`, salin nominal, hitung tenggat, tolak otomatis pengajuan lain untuk booth itu, isi `first_approved_at` |
| `reject_application(p_id, p_reason)` | Ketua | → `rejected` |
| `submit_payment_proof(p_id, p_path)` | Tenant pemilik | Tambah baris `payment_proofs` → `payment_review` |
| `verify_payment(p_id)` | Ketua / izin verifikasi | → `confirmed`, buat `reservation_number` |
| `reject_payment_proof(p_proof_id, p_reason, p_deadline)` | Ketua / izin verifikasi | → `awaiting_payment` dengan alasan dan tenggat baru |
| `cancel_reservation(p_id, p_reason)` | Ketua | Dari `awaiting_payment` / `payment_review` → `cancelled` |
| `mark_resigned(p_id)` | Ketua | Dari `confirmed` → `resigned`; `closes_booth = true` jika mulai H-1 |
| `cancel_event(p_event_id, p_reason)` | Ketua | Acara → `cancelled`; `submitted`/`awaiting_payment` → `cancelled`; `confirmed` → `awaiting_refund`; `payment_review` dibiarkan untuk dicek Ketua |
| `submit_refund_account(p_id, bank, no, nama)` | Tenant pemilik | Hanya saat `awaiting_refund` |
| `complete_refund(p_id, p_proof_path)` | Ketua | → `refunded` |
| `finish_event(p_event_id)` | Ketua | Acara → `finished` |
| `save_booth_design(...)`, `reset_booth_design(p_id, p_reason)` | Tenant pemilik sampai H-1 / Ketua | Fitur 20 |
| `save_evaluation(...)` | Ketua | Fitur 18 |
| `restrict_tenant(p_event_id, p_tenant_id, p_reason)`, `unrestrict_tenant(...)` | Ketua | Fitur 19 |
| `private.expire_overdue_payments()` (otomatis, pg_cron tiap 5 menit) | Sistem | `awaiting_payment` yang lewat `payment_deadline` → `cancelled` dengan alasan "Tenggat pembayaran terlewati (dibatalkan otomatis)". Booth kembali Tersedia; slot yang dibuka ulang → Ditutup |

---

## 10. Keputusan yang sudah diambil (11 Des)

1. Superadmin menunjuk Ketua (`can_chair`), lalu Ketua membuat acara dan otomatis jadi Ketuanya.
2. Nomor reservasi: `CB-{tahun}-{6 digit}` dari sequence Postgres.
3. Ukuran file: denah 10 MB, proposal 5 MB, bukti bayar dan bukti refund 5 MB, logo 1 MB.
4. Bukti bayar disimpan di tabel terpisah `payment_proofs`.
5. Surat PDF memakai tanda tangan & cap yang diunggah Ketua (bagian 3b); cadangannya cap buatan sistem.
6. Sudah jalan di repo (Evan): `lib/pdf/SuratKonfirmasi.js`, `lib/pdf/buatSurat.js`, `lib/email/` (kirim email + lampiran PDF lewat Gmail SMTP), `lib/storage.js`, `lib/supabase/*`, `lib/surat/*`.
7. Path proposal memakai `tenant_id`, bukan `application_id`, karena pengajuan belum ada saat file diunggah.
8. Semua path file dicek dua kali: policy Storage dan trigger database.
9. Ringkasan feedback lewat RPC `event_feedback_summary`, bukan view.

## 11. Urutan migrasi (sudah selesai semua)

| # | Migrasi | Pemilik |
|---|---|---|
| 1 | `profiles_and_roles`, `storage_buckets`, `grant_chair`, `dokumen_acara_bucket` | Evan |
| 2 | `core_events_booths_members`, `rls_helpers_and_core_policies`, `applications_supporting_views_realtime`, `rpc_core_demo_flow`, `rpc_lifecycle_refund_moderation` | Allan |
| 3 | `committee_members` | Evan |
| 4 | `storage_policies_and_path_checks`, `letters_feedback_reports` | Evan |