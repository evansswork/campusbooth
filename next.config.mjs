/** @type {import('next').NextConfig} */
const nextConfig = {
  // @react-pdf/renderer dijalankan apa adanya di server, tidak dibundel ulang
  serverExternalPackages: ['@react-pdf/renderer'],
  // Ikutkan file font ke deploy Vercel untuk route pembuat PDF
  outputFileTracingIncludes: {
    '/api/**': [
      './node_modules/@fontsource/montserrat/files/montserrat-latin-*-normal.woff',
      './node_modules/@fontsource/inter/files/inter-latin-*-normal.woff',
    ],
  },
}

export default nextConfig