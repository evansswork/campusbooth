// Rute /acara/[slug]/ajukan/[kode] (sesuai Figma 06 · Handoff ke kode -> D04 & D28).
import FormAjukan, { muatPropsAjukan } from '../ajukan'

export async function getServerSideProps(context) {
  return muatPropsAjukan(context, context.params.kode)
}

export default FormAjukan
