// Daftarkan font Montserrat & Inter (sama dengan Figma) untuk @react-pdf/renderer.
import path from 'path'
import { Font } from '@react-pdf/renderer'

let sudah = false
const f = (pkg, file) => path.join(process.cwd(), 'node_modules', '@fontsource', pkg, 'files', file)

export function daftarkanFont() {
  if (sudah) return
  Font.register({
    family: 'Montserrat',
    fonts: [
      { src: f('montserrat', 'montserrat-latin-500-normal.woff'), fontWeight: 500 },
      { src: f('montserrat', 'montserrat-latin-700-normal.woff'), fontWeight: 700 },
      { src: f('montserrat', 'montserrat-latin-800-normal.woff'), fontWeight: 800 },
    ],
  })
  Font.register({
    family: 'Inter',
    fonts: [
      { src: f('inter', 'inter-latin-400-normal.woff'), fontWeight: 400 },
      { src: f('inter', 'inter-latin-500-normal.woff'), fontWeight: 500 },
      { src: f('inter', 'inter-latin-600-normal.woff'), fontWeight: 600 },
    ],
  })
  Font.registerHyphenationCallback((kata) => [kata]) // jangan memotong kata dengan tanda hubung
  sudah = true
}