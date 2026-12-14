import { Html, Head, Main, NextScript } from 'next/document'

const FAVICON_SVG = encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">' +
    '<rect width="32" height="32" rx="7" fill="#131312"/>' +
    '<rect x="5" y="5" width="9.5" height="9.5" rx="2.6" stroke="#E5D5BC" stroke-width="2.2"/>' +
    '<rect x="17.2" y="4.2" width="10.6" height="10.6" rx="2.8" fill="#E5D5BC"/>' +
    '<rect x="5" y="17.5" width="9.5" height="9.5" rx="2.6" stroke="#E5D5BC" stroke-width="2.2"/>' +
    '<rect x="17.5" y="17.5" width="9.5" height="9.5" rx="2.6" stroke="#E5D5BC" stroke-width="2.2"/>' +
    '</svg>'
)

export default function Document() {
  return (
    <Html lang="id" className="dark">
      <Head>
        <link rel="icon" type="image/svg+xml" href={`data:image/svg+xml,${FAVICON_SVG}`} />
        <meta name="theme-color" content="#131312" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  )
}
