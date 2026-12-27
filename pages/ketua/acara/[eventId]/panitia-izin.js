import { useState } from 'react';
import KetuaLayout from '../../../../components/ketua/KetuaLayout';
import PopupGalat from '../../../../components/ketua/PopupGalat';
import { buatGalat } from '../../../../components/ketua/pesanGalat';
import BingkaiDialog from '../../../../components/ketua/BingkaiDialog';
import { requireUser } from '@/lib/supabase/require-user';
import { createClient } from '@/lib/supabase/component';

function ambilInisial(nama, email) {
  const sumber = (nama || email || 'P').trim();
  const bagian = sumber.split(/\s+/);
  if (bagian.length >= 2) {
    return `${bagian[0][0]}${bagian[1][0]}`.toUpperCase();
  }
  return sumber.slice(0, 2).toUpperCase();
}

export async function getServerSideProps(context) {
  const auth = await requireUser(context);
  if (auth.redirect) return auth;

  const { supabase, claims } = auth;
  const { eventId } = context.params;
  const userId = claims.sub;

  const [
    { data: profil, error: errProfil },
    { data: acaraSaya, error: errAcaraSaya },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, phone_wa')
      .eq('id', userId)
      .single(),
    supabase
      .from('event_members')
      .select('role, can_edit_map, can_verify_payment, events(id, slug, name, status)')
      .eq('user_id', userId),
  ]);

  if (errProfil) {
    console.error('[panitia-izin] Gagal memuat profil:', errProfil);
  }
  if (errAcaraSaya) {
    console.error('[panitia-izin] Gagal memuat acaraSaya:', errAcaraSaya);
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    eventId
  );

  const queryAcara = supabase.from('events').select('*');
  const { data: acara, error: errAcara } = isUuid
    ? await queryAcara.eq('id', eventId).single()
    : await queryAcara.eq('slug', eventId).single();

  if (errAcara || !acara) {
    if (errAcara) {
      console.error('[panitia-izin] Gagal memuat acara:', errAcara);
    }
    return { notFound: true };
  }

  const member =
    (acaraSaya || []).find((m) => m.events?.id === acara.id) || null;

  if (!member) {
    return {
      redirect: {
        destination: '/ketua',
        permanent: false,
      },
    };
  }

  if (member.role !== 'ketua') {
    return {
      redirect: {
        destination: `/ketua/acara/${acara.slug || acara.id}`,
        permanent: false,
      },
    };
  }

  // Ambil semua anggota panitia untuk acara ini beserta profilnya
  const { data: daftarAnggota, error: errAnggota } = await supabase
    .from('event_members')
    .select(
      `
      user_id,
      role,
      can_edit_map,
      can_verify_payment,
      created_at,
      profiles!event_members_user_id_fkey (
        id,
        full_name,
        phone_wa
      )
    `
    )
    .eq('event_id', acara.id)
    .order('created_at', { ascending: true });

  if (errAnggota) {
    console.error('[panitia-izin] Gagal memuat daftar panitia:', errAnggota);
  }

  // Urutkan agar Ketua Acara selalu di baris pertama
  const anggotaTerurut = (daftarAnggota || []).sort((a, b) => {
    if (a.role === 'ketua' && b.role !== 'ketua') return -1;
    if (a.role !== 'ketua' && b.role === 'ketua') return 1;
    return 0;
  });

  return {
    props: {
      acara,
      acaraSaya: acaraSaya || [],
      member,
      profil: profil
        ? { ...profil, email: claims.email || '' }
        : { full_name: 'Ketua', email: claims.email || '' },
      anggotaAwal: anggotaTerurut,
    },
  };
}

function ToggleSwitch({ checked, onChange, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none disabled:opacity-50 ${
        checked ? 'bg-[#E5D5BC]' : 'bg-[#2C2A27]'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full transition-transform ${
          checked
            ? 'translate-x-[18px] bg-[#171614]'
            : 'translate-x-1 bg-[#6E6860]'
        }`}
      />
    </button>
  );
}

export default function PanitiaIzinPage({
  acara,
  acaraSaya,
  member,
  profil,
  anggotaAwal = [],
}) {
  const [anggota, setAnggota] = useState(anggotaAwal);
  const [emailBaru, setEmailBaru] = useState('');
  const [izinDenahBaru, setIzinDenahBaru] = useState(true);
  const [izinBayarBaru, setIzinBayarBaru] = useState(false);

  const [sedangTambah, setSedangTambah] = useState(false);
  const [sedangUpdateId, setSedangUpdateId] = useState(null);
  const [modalHapus, setModalHapus] = useState(null);
  const [errorBelumDaftar, setErrorBelumDaftar] = useState(null);
  const [pesan, setPesan] = useState(null);

  const adalahKetua = member?.role === 'ketua';

  async function handleTambahPanitia(e) {
    e.preventDefault();
    if (!adalahKetua) return;

    const targetEmail = emailBaru.trim().toLowerCase();
    if (!targetEmail) return;

    setSedangTambah(true);
    setErrorBelumDaftar(null);
    setPesan(null);

    try {
      const supabase = createClient();

      const { data: memberBaru, error: errInsert } = await supabase.rpc(
        'add_committee_member',
        {
          p_event_id: acara.id,
          p_email: targetEmail,
          p_can_edit_map: izinDenahBaru,
          p_can_verify: izinBayarBaru,
        }
      );

      if (errInsert) {
        if (String(errInsert.message || '').toLowerCase().includes('belum terdaftar')) {
          setErrorBelumDaftar(
            `${targetEmail} belum punya akun CampusBooth. Minta dia mendaftar dulu, lalu tambahkan lagi.`
          );
          return;
        }
        throw errInsert;
      }

      const { data: targetProfil, error: errProfil } = await supabase
        .from('profiles')
        .select('id, full_name, phone_wa')
        .eq('id', memberBaru.user_id)
        .maybeSingle();

      setAnggota((prev) => [
        ...prev,
        {
          ...memberBaru,
          profiles: targetProfil
            ? { ...targetProfil, email: targetEmail }
            : { id: memberBaru.user_id, full_name: targetEmail, email: targetEmail },
        },
      ]);

      setEmailBaru('');
      setIzinDenahBaru(true);
      setIzinBayarBaru(false);
      if (errProfil) {
        setPesan(
          buatGalat('Panitia ditambahkan, tetapi profilnya gagal dimuat', errProfil)
        );
        return;
      }
      setPesan({
        jenis: 'sukses',
        teks: `${targetProfil?.full_name || targetEmail} berhasil ditambahkan sebagai panitia.`,
      });
    } catch (err) {
      setPesan(buatGalat('Panitia gagal ditambahkan', err));
    } finally {
      setSedangTambah(false);
    }
  }

  async function handleToggleIzin(targetUserId, field, nilaiBaru) {
    if (!adalahKetua) return;

    setSedangUpdateId(`${targetUserId}-${field}`);
    setPesan(null);

    // Optimistic UI update
    const snapshotSebelumnya = [...anggota];
    setAnggota((prev) =>
      prev.map((item) =>
        item.user_id === targetUserId ? { ...item, [field]: nilaiBaru } : item
      )
    );

    try {
      const supabase = createClient();
      const targetItem = snapshotSebelumnya.find(
        (item) => item.user_id === targetUserId
      );
      const nextEditMap =
        field === 'can_edit_map'
          ? nilaiBaru
          : Boolean(targetItem?.can_edit_map);
      const nextVerify =
        field === 'can_verify_payment'
          ? nilaiBaru
          : Boolean(targetItem?.can_verify_payment);

      const { error } = await supabase.rpc('update_committee_permissions', {
        p_event_id: acara.id,
        p_user_id: targetUserId,
        p_can_edit_map: nextEditMap,
        p_can_verify: nextVerify,
      });

      if (error) throw error;
    } catch (err) {
      setAnggota(snapshotSebelumnya);
      setPesan(buatGalat('Izin panitia gagal diubah', err));
    } finally {
      setSedangUpdateId(null);
    }
  }

  async function handleHapusPanitia(itemTarget) {
    if (!adalahKetua || !itemTarget) return;

    setSedangUpdateId(`hapus-${itemTarget.user_id}`);
    setPesan(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('remove_committee_member', {
        p_event_id: acara.id,
        p_user_id: itemTarget.user_id,
      });

      if (error) throw error;

      setAnggota((prev) =>
        prev.filter((a) => a.user_id !== itemTarget.user_id)
      );
      setModalHapus(null);
      setPesan({
        jenis: 'sukses',
        teks: `${
          itemTarget.profiles?.full_name || 'Panitia'
        } dihapus dari daftar panitia acara.`,
      });
    } catch (err) {
      setPesan(buatGalat('Panitia gagal dihapus', err));
    } finally {
      setSedangUpdateId(null);
    }
  }

  function keteranganSubNama(item) {
    if (item.role === 'ketua') return 'Ketua Acara';
    const emailMember = (item.profiles?.email || '').toLowerCase();
    const emailKontakAcara = (acara.contact_email || '').toLowerCase();
    if (item.division) return item.division;
    if (emailKontakAcara && emailMember === emailKontakAcara) {
      return 'Kontak resmi';
    }
    return 'Panitia';
  }

  return (
    <KetuaLayout
      acara={acara}
      acaraSaya={acaraSaya}
      member={member}
      profil={profil}
    >
      <div
        style={{
          background:
            'radial-gradient(25% 20% at 0% 105%, rgba(201, 169, 122, 0.05) 0%, rgba(201, 169, 122, 0.025) 40%, rgba(201, 169, 122, 0.006) 75%, rgba(201, 169, 122, 0) 100%), radial-gradient(30% 25% at 100% -5%, rgba(229, 213, 188, 0.07) 0%, rgba(229, 213, 188, 0.035) 40%, rgba(229, 213, 188, 0.0084) 75%, rgba(229, 213, 188, 0) 100%), #131312',
        }}
        className="min-h-screen text-[#F3EFEA] p-6 md:px-8 md:pb-8 md:pt-7"
      >
        <div className="max-w-[1320px] mx-auto space-y-6">
          {/* Header Halaman */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-3 text-[11px] font-semibold tracking-[0.12em] uppercase text-[#9D968C]">
              <span>
                {adalahKetua ? 'KETUA ACARA' : 'PANITIA ACARA'} · {acara.name}
              </span>
              <span className="w-8 h-px bg-[#3A3733]" />
            </div>
            <h1 className="text-[32px] font-extrabold tracking-tight text-[#F7F4EF] leading-none">
              Panitia &amp; izin
            </h1>
            <p className="text-xs text-[#8E877D] pt-1">
              Tambahkan panitia lewat email akun yang sudah terdaftar, lalu pilih
              izinnya untuk acara ini.
            </p>
          </div>

          {/* Notifikasi Feedback Umum */}
          {pesan?.jenis === 'sukses' && (
            <div
              role="status"
              className="p-3.5 rounded-2xl text-xs border bg-[#16261E] border-[#264D39] text-[#A8E6C3]"
            >
              {pesan.teks}
            </div>
          )}

          {/* Kartu Tambah Panitia */}
          {adalahKetua && (
            <section className="bg-[#181715] rounded-2xl border border-[#2A2825] p-6 space-y-4">
              <h2 className="text-base font-bold text-[#F5F2EC]">
                Tambah panitia
              </h2>

              <form onSubmit={handleTambahPanitia} className="space-y-2">
                <label htmlFor="panitia-izin-email-akun" className="block text-xs font-semibold text-[#D6D0C7]">
                  Email akun
                </label>
                <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                  <input
                    id="panitia-izin-email-akun"
                    type="email"
                    required
                    value={emailBaru}
                    onChange={(e) => {
                      setEmailBaru(e.target.value);
                      if (errorBelumDaftar) setErrorBelumDaftar(null);
                    }}
                    placeholder="fikri.ramadhan@kampus.ac.id"
                    className="flex-1 px-4 py-2.5 rounded-xl bg-[#1C1B19] border border-[#2B2926] text-xs text-[#E8E3DA] placeholder-[#6B655D] focus:outline-none focus:border-[#E5D5BC] transition"
                  />

                  <div className="flex flex-wrap items-center gap-6">
                    <div className="flex items-center gap-2.5">
                      <ToggleSwitch
                        checked={izinDenahBaru}
                        onChange={setIzinDenahBaru}
                      />
                      <span className="text-xs font-semibold text-[#E8E3DA]">
                        Edit denah
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <ToggleSwitch
                        checked={izinBayarBaru}
                        onChange={setIzinBayarBaru}
                      />
                      <span className="text-xs font-semibold text-[#E8E3DA]">
                        Verifikasi pembayaran
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={sedangTambah || !emailBaru.trim()}
                      className="px-5 py-2.5 rounded-xl bg-[#E5D5BC] text-[#171614] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
                    >
                      {sedangTambah ? 'Menambahkan...' : 'Tambahkan'}
                    </button>
                  </div>
                </div>
              </form>
            </section>
          )}

          {/* Tabel Daftar Panitia & Izin */}
          <section className="bg-[#181715] rounded-2xl border border-[#2A2825] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#262422] text-[11px] font-medium text-[#8C857B]">
                    <th className="py-3.5 px-6 w-[34%]">Nama</th>
                    <th className="py-3.5 px-4 w-[28%]">Email</th>
                    <th className="py-3.5 px-4 w-[14%]">Edit denah</th>
                    <th className="py-3.5 px-4 w-[14%]">Verifikasi bayar</th>
                    <th className="py-3.5 px-6 text-right w-[10%]"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#23211F] text-xs">
                  {anggota.map((item) => {
                    const isKetuaRow = item.role === 'ketua';
                    const namaLengkap =
                      item.profiles?.full_name || 'Pengguna CampusBooth';
                    const emailAnggota = item.profiles?.email || '-';
                    const inisial = ambilInisial(namaLengkap, emailAnggota);

                    return (
                      <tr
                        key={item.user_id}
                        className="hover:bg-[#1C1B18] transition-colors"
                      >
                        {/* Kolom Nama + Avatar Inisial */}
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-3.5">
                            <div className="w-9 h-9 rounded-full bg-[#24221F] border border-[#322F2B] flex items-center justify-center text-[11px] font-bold text-[#D6D0C7] shrink-0">
                              {inisial}
                            </div>
                            <div>
                              <p className="font-bold text-[#F5F2EC]">
                                {namaLengkap}
                              </p>
                              <p className="text-[11px] text-[#8C857B] mt-0.5">
                                {keteranganSubNama(item)}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Kolom Email */}
                        <td className="py-4 px-4 text-[#B8B1A6]">
                          {emailAnggota}
                        </td>

                        {/* Kolom Edit denah */}
                        <td className="py-4 px-4">
                          {isKetuaRow ? (
                            <span className="text-[11px] text-[#9D968C]">
                              Semua akses
                            </span>
                          ) : (
                            <ToggleSwitch
                              checked={Boolean(item.can_edit_map)}
                              disabled={
                                !adalahKetua ||
                                sedangUpdateId === `${item.user_id}-can_edit_map`
                              }
                              onChange={(val) =>
                                handleToggleIzin(
                                  item.user_id,
                                  'can_edit_map',
                                  val
                                )
                              }
                            />
                          )}
                        </td>

                        {/* Kolom Verifikasi bayar */}
                        <td className="py-4 px-4">
                          {isKetuaRow ? (
                            <span className="text-[11px] text-[#9D968C]">
                              Semua akses
                            </span>
                          ) : (
                            <ToggleSwitch
                              checked={Boolean(item.can_verify_payment)}
                              disabled={
                                !adalahKetua ||
                                sedangUpdateId ===
                                  `${item.user_id}-can_verify_payment`
                              }
                              onChange={(val) =>
                                handleToggleIzin(
                                  item.user_id,
                                  'can_verify_payment',
                                  val
                                )
                              }
                            />
                          )}
                        </td>

                        {/* Kolom Aksi Hapus */}
                        <td className="py-4 px-6 text-right">
                          {!isKetuaRow && adalahKetua && (
                            <button
                              type="button"
                              onClick={() => setModalHapus(item)}
                              className="text-xs font-semibold text-[#D96B6B] hover:text-[#F28B8B] transition"
                            >
                              Hapus
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Banner Error Email Belum Terdaftar di Bagian Bawah Tabel */}
            {errorBelumDaftar && (
              <div className="px-6 py-3.5 bg-[#2A1718] border-t border-[#4F2527] flex items-center gap-2.5 text-xs text-[#E89B9B]">
                <span className="shrink-0">✉</span>
                <span>{errorBelumDaftar}</span>
              </div>
            )}
          </section>

          {/* Banner Peringatan Panitia Tidak Bisa Mengajukan Booth */}
          <div className="px-5 py-3.5 rounded-2xl bg-[#191E29] border border-[#283145] flex items-center gap-3 text-xs text-[#9BB0D9]">
            <span className="text-sm shrink-0">⚠</span>
            <span>
              Panitia tidak dapat mengajukan booth di acara ini. Sistem menolak
              pengajuan dari akun yang terdaftar sebagai panitia.
            </span>
          </div>
        </div>

        {/* Modal Konfirmasi Hapus Panitia */}
        {modalHapus && (
          <BingkaiDialog
            idJudul="judul-hapus-panitia"
            onTutup={() => setModalHapus(null)}
            terkunci={sedangUpdateId === `hapus-${modalHapus.user_id}`}
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          >
            <div className="bg-[#191816] border border-[#2B2927] rounded-2xl max-w-md w-full p-6 space-y-4 text-[#F3EFEA]">
              <h3 id="judul-hapus-panitia" className="text-base font-bold">
                Hapus Panitia?
              </h3>
              <p className="text-xs text-[#9D968C] leading-relaxed">
                Akses{' '}
                <span className="font-semibold text-[#F3EFEA]">
                  {modalHapus.profiles?.full_name ||
                    modalHapus.profiles?.email}
                </span>{' '}
                untuk mengelola acara{' '}
                <span className="font-semibold text-[#F3EFEA]">
                  {acara.name}
                </span>{' '}
                akan dicabut.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={sedangUpdateId === `hapus-${modalHapus.user_id}`}
                  onClick={() => setModalHapus(null)}
                  className="px-4 py-2 rounded-xl border border-[#2E2C29] text-xs font-medium text-[#B8B1A6]"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => handleHapusPanitia(modalHapus)}
                  disabled={
                    sedangUpdateId === `hapus-${modalHapus.user_id}`
                  }
                  className="px-4 py-2 rounded-xl bg-[#D94A4A] text-white text-xs font-bold disabled:opacity-40"
                >
                  {sedangUpdateId === `hapus-${modalHapus.user_id}`
                    ? 'Menghapus...'
                    : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </BingkaiDialog>
        )}
      </div>
      <PopupGalat pesan={pesan} onTutup={() => setPesan(null)} />
    </KetuaLayout>
  );
}