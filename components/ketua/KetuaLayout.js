import Link from "next/link";
import { useRouter } from "next/router";
import { Inter, Montserrat } from "next/font/google";
import { Ikon, Logo } from "./Icon";

const inter = Inter({ subsets: ["latin"] });
const montserrat = Montserrat({ subsets: ["latin"] });

const base = "/ketua/acara/[eventId]";
const menu = [
  ["Dashboard", "", "dashboard"],
  ["Acara & kontak", "/kontak", "acara"],
  ["Editor denah", "/denah", "denah"],
  ["Pengajuan", "/pengajuan", "pengajuan"],
  ["Pembayaran", "/pembayaran", "pembayaran"],
  ["Panitia & izin", "/panitia", "panitia"],
  ["Setelah acara", "/evaluasi", "evaluasi"],
];

export default function KetuaLayout({ title, actions, children }) {
  const router = useRouter();
  const eventId = router.query.eventId || "demo";

  return (
    <div className={`${inter.className} flex min-h-screen bg-[#131312] text-[#F3EDE2]`}>
      <aside className="sticky top-0 flex h-screen w-[270px] shrink-0 flex-col border-r border-white/5 bg-[#171715] px-5 py-6">
        <div className="mb-7 flex items-center gap-2.5">
          <Logo />
          <p className={`${montserrat.className} text-[15px] font-medium tracking-[0.12em] text-[#E5D5BC]`}>
            CAMPUS<span className="font-extrabold">BOOTH</span>
          </p>
        </div>

        <div className="mb-6 flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
          <div>
            <p className="text-sm font-semibold">Bazar Kampus 2026</p>
            <p className="mt-1 text-xs text-[#938D83]">Kamu: Ketua Acara</p>
          </div>
          <span className="text-[#938D83]"><Ikon nama="bawah" size={16} /></span>
        </div>

        <nav className="flex flex-col gap-1">
          {menu.map(([label, path, ikon]) => {
            const active = router.pathname === base + path;
            return (
              <Link key={label} href={`/ketua/acara/${eventId}${path}`}
                className={`flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm ${
                  active ? "bg-[#E5D5BC] font-semibold text-[#131312]" : "text-[#938D83] hover:bg-white/5"
                }`}>
                <Ikon nama={ikon} />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E5D5BC] text-sm font-bold text-[#131312]">DP</div>
          <div>
            <p className="text-sm font-semibold">Dimas Pratama</p>
            <p className="text-xs text-[#938D83]">dimas@kampus.ac.id</p>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-8 py-7">
        <div className="mb-6 flex items-center justify-between">
          <h1 className={`${montserrat.className} text-4xl font-extrabold`}>{title}</h1>
          {actions}
        </div>
        {children}
      </main>
    </div>
  );
}