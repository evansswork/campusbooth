const bentuk = {
  dashboard: "M3 3h5v5H3z M12 3h5v5h-5z M12 12h5v5h-5z M3 12h5v5H3z",
  acara: "M3 5h14v12H3z M3 9h14 M7 3v4 M13 3v4",
  denah: "M3 5l4.5-2 5 2L17 3v12l-4.5 2-5-2L3 17z M7.5 3v12 M12.5 5v12",
  pengajuan: "M5 2.5h6.5L16 7v10.5H5z M11.5 2.5V7H16 M8 11h5 M8 14h5",
  pembayaran: "M2.5 4.5h15v11h-15z M2.5 8.5h15",
  panitia: "M10 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M2 17c0-3 2-4.5 5-4.5s5 1.5 5 4.5 M13 4.2a3 3 0 0 1 0 5.6 M14.5 12.8c2.2.5 3.5 2 3.5 4.2",
  evaluasi: "M10 2.5l2.3 4.7 5.2.7-3.8 3.6.9 5.2-4.6-2.5-4.6 2.5.9-5.2-3.8-3.6 5.2-.7z",
  bawah: "M5 8l5 5 5-5",
  rumah: "M3 9l7-6 7 6 M5 7.5V17h10V7.5 M8 17v-5h4v5",
  daftar: "M3 4.5h2v2H3z M3 9h2v2H3z M3 13.5h2v2H3z M8.5 5.5H17 M8.5 10H17 M8.5 14.5H17",
  kiri: "M16 10H4 M9 5l-5 5 5 5",
};

export function Ikon({ nama, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d={bentuk[nama]} />
    </svg>
  );
}

export function Logo() {
  const kotak = (x, y, isi) => (
    <rect x={x} y={y} width="10.9" height="10.9" rx="2.6"
      fill={isi ? "#E5D5BC" : "none"} stroke={isi ? "none" : "#E5D5BC"} strokeWidth="1.97" />
  );
  return (
    <svg width="26" height="26" viewBox="0 0 28 28">
      {kotak(1.75, 1.75)}
      {kotak(15.3, 1.75, true)}
      {kotak(1.75, 15.3)}
      {kotak(15.3, 15.3)}
    </svg>
  );
}