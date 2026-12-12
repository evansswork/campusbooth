// Rute /acara/[slug]/3d (sesuai Figma 06 · Handoff ke kode -> D10 · Denah 3D publik).
import LayarDenahAcara, { getServerSideProps as baseGSSP } from './index'

export async function getServerSideProps(context) {
  const hasil = await baseGSSP(context)
  if ('props' in hasil) {
    return { props: { ...hasil.props, modeAwal: '3d' } }
  }
  return hasil
}

export default function DenahAcara3D(props) {
  return <LayarDenahAcara {...props} modeAwal="3d" />
}
