import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

// Scene booth untuk panitia. Satuan: meter. Muka depan booth menghadap +Z,
// lantai ada di y = 0. Diimpor lewat next/dynamic (ssr: false).

const KAYU = '#A67C52';
const KAYU_GELAP = '#7A5838';
const KREM = '#EAE3D6';
const LOGAM = '#C9C4BA';
const GELAP = '#1F1A14';

const TITIK_FOKUS = [0, 1.1, 0];
const JARAK_AWAL = 8.8;
export const ZOOM_MIN = 65;
export const ZOOM_MAKS = 165;

// Sudut kamera: putar = mengelilingi booth, naik = dari atas (0) ke mendatar
const SUDUT = {
  '3d': { putar: 0.62, naik: 1.18 },
  depan: { putar: 0, naik: 1.5 },
  atas: { putar: 0, naik: 0.01 },
};

const jarakDariPersen = (persen) => JARAK_AWAL / (persen / 100);

/* ------------------------------ Tekstur ------------------------------ */

function pecahBaris(teks) {
  const kata = teks.split(/\s+/).filter(Boolean);
  const pilihan = [[kata.join(' ')]];
  for (let i = 1; i < kata.length; i++) {
    pilihan.push([kata.slice(0, i).join(' '), kata.slice(i).join(' ')]);
  }
  return pilihan;
}

// Mencari susunan (1 atau 2 baris) dengan huruf terbesar yang masih muat
function gambarTeksPapan(ctx, teks, lebar, tinggi, padding) {
  const font = (px) => `800 ${px}px system-ui, "Segoe UI", Arial, sans-serif`;
  let terbaik = { ukuran: 0, baris: [teks] };

  pecahBaris(teks).forEach((baris) => {
    ctx.font = font(100);
    const terlebar = Math.max(...baris.map((b) => ctx.measureText(b).width), 1);
    const ukuran = Math.min(
      ((lebar - padding * 2) / terlebar) * 100,
      (tinggi - padding * 2) / (baris.length * 1.12)
    );
    if (ukuran > terbaik.ukuran) terbaik = { ukuran, baris };
  });

  const { ukuran, baris } = terbaik;
  ctx.font = font(ukuran);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  baris.forEach((b, i) => {
    const y = tinggi / 2 + (i - (baris.length - 1) / 2) * ukuran * 1.12;
    ctx.fillText(b, lebar / 2, y + ukuran * 0.04);
  });
}

function buatTekstur(lebar, tinggi, gambar) {
  const kanvas = document.createElement('canvas');
  kanvas.width = lebar;
  kanvas.height = tinggi;
  gambar(kanvas.getContext('2d'));
  const tekstur = new THREE.CanvasTexture(kanvas);
  tekstur.colorSpace = THREE.SRGBColorSpace;
  tekstur.anisotropy = 8;
  return tekstur;
}

function useTekstur(buat, kunci) {
  // Digambar ulang hanya bila isinya berubah
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/use-memo
  const tekstur = useMemo(buat, kunci);
  useEffect(() => () => tekstur.dispose(), [tekstur]);
  return tekstur;
}

/* --------------------------- Papan & logo ---------------------------- */

function PapanNama({ teks, warna, lebar, tinggi, position }) {
  const tekstur = useTekstur(() => {
    const px = 1024;
    const py = Math.round((px * tinggi) / lebar);
    return buatTekstur(px, py, (ctx) => {
      ctx.fillStyle = GELAP;
      ctx.fillRect(0, 0, px, py);
      ctx.strokeStyle = warna;
      ctx.lineWidth = 20;
      ctx.strokeRect(10, 10, px - 20, py - 20);
      ctx.fillStyle = '#F7F4EF';
      gambarTeksPapan(ctx, teks, px, py, 48);
    });
  }, [teks, warna, lebar, tinggi]);

  return (
    <group position={position}>
      <Kotak ukuran={[lebar, tinggi, 0.04]} warna={GELAP} />
      <mesh position={[0, 0, 0.022]}>
        <planeGeometry args={[lebar, tinggi]} />
        <meshBasicMaterial map={tekstur} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Logo({ url, inisial, warna, radius, position }) {
  // Tetap null bila logo kosong atau gagal dimuat, sehingga inisial yang tampil
  const [gambar, setGambar] = useState(null);

  useEffect(() => {
    if (!url) return undefined;
    let aktif = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (aktif && img.naturalWidth > 0) setGambar(img);
    };
    img.src = url;
    return () => {
      aktif = false;
      img.onload = null;
    };
  }, [url]);

  const tekstur = useTekstur(
    () =>
      buatTekstur(256, 256, (ctx) => {
        ctx.fillStyle = gambar ? '#FFFFFF' : warna;
        ctx.fillRect(0, 0, 256, 256);
        if (gambar) {
          const skala = Math.max(
            256 / gambar.naturalWidth,
            256 / gambar.naturalHeight
          );
          const w = gambar.naturalWidth * skala;
          const h = gambar.naturalHeight * skala;
          ctx.drawImage(gambar, (256 - w) / 2, (256 - h) / 2, w, h);
        } else {
          ctx.fillStyle = '#FFFFFF';
          gambarTeksPapan(ctx, inisial, 256, 256, 62);
        }
      }),
    [gambar, inisial, warna]
  );

  return (
    <group position={position}>
      <mesh>
        <circleGeometry args={[radius * 1.12, 48]} />
        <meshStandardMaterial color={GELAP} />
      </mesh>
      <mesh position={[0, 0, 0.006]}>
        <circleGeometry args={[radius, 48]} />
        <meshBasicMaterial map={tekstur} toneMapped={false} />
      </mesh>
    </group>
  );
}

/* ------------------------------ Bagian ------------------------------- */

function Kotak({ ukuran, warna, ...lain }) {
  return (
    <mesh {...lain}>
      <boxGeometry args={ukuran} />
      <meshStandardMaterial color={warna} roughness={0.8} />
    </mesh>
  );
}

function Batang({ radius = 0.035, panjang, warna = LOGAM, ...lain }) {
  return (
    <mesh {...lain}>
      <cylinderGeometry args={[radius, radius, panjang, 16]} />
      <meshStandardMaterial color={warna} roughness={0.55} />
    </mesh>
  );
}

function Tiang({ titik, dari = 0, sampai }) {
  return titik.map(([x, z]) => (
    <Batang
      key={`${x}:${z}`}
      panjang={sampai - dari}
      position={[x, (dari + sampai) / 2, z]}
    />
  ));
}

// Kain tepi: potongan berselang-seling warna atap dan krem.
// `runcing` membuat ujung bawahnya bergerigi.
function KainTepi({ lebar, tinggi, warna, runcing = false, ...lain }) {
  const jumlah = Math.max(4, Math.round(lebar / 0.3));
  const w = lebar / jumlah;

  const bentuk = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(w / 2, runcing ? -tinggi * 0.45 : -tinggi);
    if (runcing) s.lineTo(0, -tinggi);
    s.lineTo(-w / 2, runcing ? -tinggi * 0.45 : -tinggi);
    s.closePath();
    return s;
  }, [w, tinggi, runcing]);

  return (
    <group {...lain}>
      {Array.from({ length: jumlah }, (_, i) => (
        <mesh key={i} position={[-lebar / 2 + w * (i + 0.5), 0, 0]}>
          <shapeGeometry args={[bentuk]} />
          <meshStandardMaterial
            color={i % 2 ? KREM : warna}
            side={THREE.DoubleSide}
            roughness={0.9}
          />
        </mesh>
      ))}
    </group>
  );
}

function KainKeliling({ lebar, dalam, y, ...lain }) {
  return (
    <>
      <KainTepi lebar={lebar} position={[0, y, dalam / 2]} {...lain} />
      <KainTepi
        lebar={lebar}
        position={[0, y, -dalam / 2]}
        rotation={[0, Math.PI, 0]}
        {...lain}
      />
      <KainTepi
        lebar={dalam}
        position={[lebar / 2, y, 0]}
        rotation={[0, Math.PI / 2, 0]}
        {...lain}
      />
      <KainTepi
        lebar={dalam}
        position={[-lebar / 2, y, 0]}
        rotation={[0, -Math.PI / 2, 0]}
        {...lain}
      />
    </>
  );
}

function Gelas({ position, warna = '#F7F3EA' }) {
  return (
    <mesh position={position}>
      <cylinderGeometry args={[0.055, 0.04, 0.16, 20]} />
      <meshStandardMaterial color={warna} roughness={0.6} />
    </mesh>
  );
}

function Roda({ position }) {
  return (
    <group position={position} rotation={[0, Math.PI / 2, 0]}>
      <mesh>
        <torusGeometry args={[0.36, 0.05, 14, 40]} />
        <meshStandardMaterial color="#2A2622" roughness={0.9} />
      </mesh>
      {[0, 1, 2, 3].map((i) => (
        <Batang
          key={i}
          radius={0.018}
          panjang={0.7}
          warna={KAYU}
          rotation={[0, 0, (i * Math.PI) / 4]}
        />
      ))}
      <Batang
        radius={0.075}
        panjang={0.12}
        warna={KAYU_GELAP}
        rotation={[Math.PI / 2, 0, 0]}
      />
    </group>
  );
}

/* ----------------------------- Template ------------------------------ */

function Tenda({ warna, teks, logo, inisial }) {
  const tepi = 2.15;
  return (
    <>
      <Tiang
        titik={[
          [-1.4, 1.15],
          [1.4, 1.15],
          [-1.4, -1.15],
          [1.4, -1.15],
        ]}
        sampai={tepi}
      />

      {/* Atap limas: kerucut 4 sisi yang diputar 45° lalu dilebarkan */}
      <group position={[0, tepi + 0.45, 0]} scale={[3.1, 1, 2.6]}>
        <mesh rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[Math.SQRT1_2, 0.9, 4]} />
          <meshStandardMaterial color={warna} flatShading roughness={0.85} />
        </mesh>
      </group>
      <KainKeliling lebar={3.1} dalam={2.6} y={tepi + 0.01} tinggi={0.24} warna={warna} />

      {/* Kain belakang */}
      <Kotak ukuran={[2.76, 2.05, 0.03]} warna={KREM} position={[0, 1.05, -1.15]} />

      {/* Meja counter depan */}
      <Kotak ukuran={[2.5, 0.86, 0.55]} warna={KREM} position={[0, 0.43, 0.8]} />
      <Kotak ukuran={[2.64, 0.07, 0.68]} warna={KAYU} position={[0, 0.895, 0.8]} />
      <Gelas position={[-0.85, 1.01, 0.85]} />
      <Gelas position={[-0.65, 1.01, 0.72]} warna={KAYU_GELAP} />
      <Gelas position={[0.85, 1.01, 0.8]} />

      {/* Papan nama tergantung di bawah tepi atap */}
      <Batang radius={0.012} panjang={0.2} position={[-0.85, 1.87, 1.33]} />
      <Batang radius={0.012} panjang={0.2} position={[0.85, 1.87, 1.33]} />
      <PapanNama
        teks={teks}
        warna={warna}
        lebar={2}
        tinggi={0.42}
        position={[0, 1.6, 1.33]}
      />
      <Logo
        key={logo || 'inisial'}
        url={logo}
        inisial={inisial}
        warna={warna}
        radius={0.27}
        position={[0, 0.43, 1.082]}
      />
    </>
  );
}

function MejaKanopi({ warna, teks, logo, inisial }) {
  const atap = 2.3;
  return (
    <>
      <Tiang
        titik={[
          [-1.3, 0.85],
          [1.3, 0.85],
          [-1.3, -0.85],
          [1.3, -0.85],
        ]}
        sampai={atap}
      />
      <Kotak ukuran={[2.9, 0.09, 2]} warna={warna} position={[0, atap + 0.045, 0]} />
      <KainTepi
        runcing
        lebar={2.9}
        tinggi={0.3}
        warna={warna}
        position={[0, atap, 1.002]}
      />

      {/* Meja: papan atas + 4 kaki */}
      <Kotak ukuran={[2.3, 0.08, 0.8]} warna={KAYU} position={[0, 0.9, 0.45]} />
      {[
        [-1.05, 0.13],
        [1.05, 0.13],
        [-1.05, 0.77],
        [1.05, 0.77],
      ].map(([x, z]) => (
        <Kotak
          key={`${x}:${z}`}
          ukuran={[0.08, 0.86, 0.08]}
          warna={KAYU_GELAP}
          position={[x, 0.43, z]}
        />
      ))}
      <Gelas position={[-0.8, 1.02, 0.5]} />
      <Gelas position={[-0.58, 1.02, 0.35]} warna={KAYU_GELAP} />
      <Kotak ukuran={[0.42, 0.2, 0.3]} warna={KREM} position={[0.7, 1.04, 0.4]} />

      {/* Logo dan papan nama di bagian depan meja */}
      <Logo
        key={logo || 'inisial'}
        url={logo}
        inisial={inisial}
        warna={warna}
        radius={0.2}
        position={[-0.8, 0.63, 0.86]}
      />
      <PapanNama
        teks={teks}
        warna={warna}
        lebar={1.5}
        tinggi={0.4}
        position={[0.25, 0.63, 0.84]}
      />
    </>
  );
}

function Gerobak({ warna, teks, logo, inisial }) {
  const atasBadan = 1.3;
  const tepi = 2.2;
  return (
    <>
      <Roda position={[-1.1, 0.41, -0.05]} />
      <Roda position={[1.1, 0.41, -0.05]} />
      <Batang
        radius={0.03}
        panjang={2.2}
        warna="#2A2622"
        position={[0, 0.41, -0.05]}
        rotation={[0, 0, Math.PI / 2]}
      />
      {/* Kaki penyangga saat gerobak berhenti */}
      <Kotak ukuran={[0.07, 0.5, 0.07]} warna={KAYU_GELAP} position={[-0.8, 0.25, 0.38]} />
      <Kotak ukuran={[0.07, 0.5, 0.07]} warna={KAYU_GELAP} position={[0.8, 0.25, 0.38]} />

      {/* Badan gerobak */}
      <Kotak ukuran={[2, 0.8, 0.95]} warna={KREM} position={[0, 0.88, 0]} />
      <Kotak ukuran={[2.02, 0.07, 0.97]} warna={warna} position={[0, 0.52, 0]} />
      <Kotak ukuran={[2.14, 0.07, 1.08]} warna={KAYU} position={[0, atasBadan, 0]} />

      {/* Dua gagang dorong di belakang */}
      {[-0.75, 0.75].map((x) => (
        <group key={x}>
          <Batang
            radius={0.032}
            panjang={0.8}
            warna={KAYU_GELAP}
            position={[x, 1.02, -0.86]}
            rotation={[Math.PI / 2, 0, 0]}
          />
          <Batang
            radius={0.045}
            panjang={0.2}
            warna="#2A2622"
            position={[x, 1.02, -1.24]}
            rotation={[Math.PI / 2, 0, 0]}
          />
        </group>
      ))}

      {/* Kanopi kecil melengkung di atas dua tiang */}
      <Tiang
        titik={[
          [-0.9, 0],
          [0.9, 0],
        ]}
        dari={atasBadan}
        sampai={tepi + 0.25}
      />
      <group position={[0, tepi, 0]} scale={[1, 0.5, 1]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.68, 0.68, 2.3, 32, 1, false, 0, Math.PI]} />
          <meshStandardMaterial
            color={warna}
            side={THREE.DoubleSide}
            roughness={0.85}
          />
        </mesh>
      </group>
      <KainTepi lebar={2.3} tinggi={0.16} warna={warna} position={[0, tepi, 0.68]} />
      <KainTepi
        lebar={2.3}
        tinggi={0.16}
        warna={warna}
        position={[0, tepi, -0.68]}
        rotation={[0, Math.PI, 0]}
      />

      <Gelas position={[-0.6, 1.41, 0.15]} />
      <Gelas position={[-0.4, 1.41, -0.05]} warna={KAYU_GELAP} />
      <Kotak ukuran={[0.6, 0.28, 0.4]} warna="#D8D0C3" position={[0.45, 1.47, 0]} />

      <Logo
        key={logo || 'inisial'}
        url={logo}
        inisial={inisial}
        warna={warna}
        radius={0.22}
        position={[-0.68, 0.91, 0.485]}
      />
      <PapanNama
        teks={teks}
        warna={warna}
        lebar={1.25}
        tinggi={0.44}
        position={[0.28, 0.91, 0.5]}
      />
    </>
  );
}

const TEMPLATE = { tenda: Tenda, meja: MejaKanopi, gerobak: Gerobak };

/* ------------------------------ Kamera ------------------------------- */

// `perintah`: { tampilan } | { zoom: selisih persen } | { reset: true }.
// Objek baru = perintah baru, jadi menekan tombol yang sama tetap bereaksi.
function KontrolKamera({ perintah, onZoom, onPutar }) {
  const controlsRef = useRef(null);
  const tujuanRef = useRef(null);
  const putarAwalRef = useRef(null);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);

  function posisiSekarang() {
    const c = controlsRef.current;
    return {
      putar: c.getAzimuthalAngle(),
      naik: c.getPolarAngle(),
      jarak: c.getDistance(),
    };
  }

  useEffect(() => {
    if (!perintah || !controlsRef.current) return;
    const dasar = tujuanRef.current || posisiSekarang();
    const tujuan = { ...dasar };
    if (perintah.tampilan) Object.assign(tujuan, SUDUT[perintah.tampilan]);
    if (perintah.reset) Object.assign(tujuan, SUDUT['3d'], { jarak: JARAK_AWAL });
    if (perintah.zoom) {
      const persen = Math.round((JARAK_AWAL / dasar.jarak) * 100) + perintah.zoom;
      tujuan.jarak = jarakDariPersen(
        Math.min(ZOOM_MAKS, Math.max(ZOOM_MIN, persen))
      );
    }
    tujuanRef.current = tujuan;
    invalidate();
  }, [perintah, invalidate]);

  useFrame((_, delta) => {
    const tujuan = tujuanRef.current;
    const controls = controlsRef.current;
    if (!tujuan || !controls) return;

    const kini = posisiSekarang();
    // Jeda antar-frame bisa panjang pada frameloop "demand"
    const t = 1 - Math.exp(-9 * Math.min(delta, 0.05));
    const selisihPutar =
      THREE.MathUtils.euclideanModulo(tujuan.putar - kini.putar + Math.PI, Math.PI * 2) -
      Math.PI;
    const sampai =
      Math.abs(selisihPutar) < 0.002 &&
      Math.abs(tujuan.naik - kini.naik) < 0.002 &&
      Math.abs(tujuan.jarak - kini.jarak) < 0.005;
    const k = sampai ? 1 : t;

    const posisi = new THREE.Vector3().setFromSphericalCoords(
      kini.jarak + (tujuan.jarak - kini.jarak) * k,
      Math.max(0.0001, kini.naik + (tujuan.naik - kini.naik) * k),
      kini.putar + selisihPutar * k
    );
    camera.position.copy(posisi.add(controls.target));
    controls.update();

    if (sampai) tujuanRef.current = null;
    else invalidate();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      target={TITIK_FOKUS}
      enableDamping
      dampingFactor={0.12}
      enablePan={false}
      minDistance={jarakDariPersen(ZOOM_MAKS)}
      maxDistance={jarakDariPersen(ZOOM_MIN)}
      minPolarAngle={0}
      maxPolarAngle={Math.PI / 2 - 0.04}
      onStart={() => {
        // Pengguna mengambil alih: hentikan animasi kamera yang berjalan
        tujuanRef.current = null;
        putarAwalRef.current = posisiSekarang();
      }}
      onEnd={() => {
        const awal = putarAwalRef.current;
        const kini = posisiSekarang();
        if (
          awal &&
          (Math.abs(awal.putar - kini.putar) > 0.01 ||
            Math.abs(awal.naik - kini.naik) > 0.01)
        ) {
          onPutar();
        }
      }}
      onChange={() => {
        if (!controlsRef.current) return;
        onZoom(Math.round((JARAK_AWAL / controlsRef.current.getDistance()) * 100));
      }}
    />
  );
}

// Kartu grafis bisa memutus konteks WebGL; modal lalu beralih ke gambar cadangan
function PantauKonteks({ onGagal }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const kanvas = gl.domElement;
    kanvas.addEventListener('webglcontextlost', onGagal);
    return () => kanvas.removeEventListener('webglcontextlost', onGagal);
  }, [gl, onGagal]);
  return null;
}

// ContactShadows dari drei mengaburkan bayangan di bidang y = 0, jadi harus
// dipasang sedikit di bawahnya. Array ini juga harus tetap (bukan ditulis di
// JSX), karena setiap array baru membuat buffer bayangan baru.
const UKURAN_LANTAI = [3.9, 3.4];

const POSISI_AWAL = new THREE.Vector3()
  .setFromSphericalCoords(JARAK_AWAL, SUDUT['3d'].naik, SUDUT['3d'].putar)
  .add(new THREE.Vector3(...TITIK_FOKUS))
  .toArray();

export default function SceneBooth3D({
  template,
  warna,
  teks,
  logo,
  inisial,
  perintah,
  onZoom,
  onPutar,
  onGagal,
}) {
  const Bentuk = TEMPLATE[template] || Tenda;
  const papan = String(teks || '').trim().toUpperCase() || 'NAMA USAHA';

  return (
    <Canvas
      flat
      frameloop="demand"
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true }}
      camera={{ position: POSISI_AWAL, fov: 32, near: 0.1, far: 50 }}
    >
      <hemisphereLight args={['#FFFFFF', '#8A8175', 1.7]} />
      <directionalLight position={[4, 6, 5]} intensity={1.9} />
      <directionalLight position={[-5, 3, -3]} intensity={0.5} />

      <Kotak ukuran={[3.9, 0.06, 3.4]} warna="#5E564A" position={[0, -0.04, 0]} />
      <ContactShadows
        position={[0, -0.002, 0]}
        scale={UKURAN_LANTAI}
        far={1.6}
        blur={1.6}
        opacity={0.85}
        resolution={512}
      />

      <Bentuk warna={warna} teks={papan} logo={logo} inisial={inisial} />

      <KontrolKamera perintah={perintah} onZoom={onZoom} onPutar={onPutar} />
      <PantauKonteks onGagal={onGagal} />
    </Canvas>
  );
}
