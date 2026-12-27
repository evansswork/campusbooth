/** @type {import('next').NextConfig} */
const nextConfig = {
  // Jangan umumkan framework lewat header X-Powered-By
  poweredByHeader: false,
  // Header keamanan untuk semua halaman dan API
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]
  },
  // Tailwind v4 lewat loader Turbopack
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'] },
    },
  },
  // Alias sub-rute /pengajuan-saya/* ke /pengajuan/* agar konsisten dengan link email backend
  async rewrites() {
    return [
      { source: '/pengajuan-saya/:path*', destination: '/pengajuan/:path*' },
    ]
  },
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