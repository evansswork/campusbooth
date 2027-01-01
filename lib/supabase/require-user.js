// Proteksi halaman wajib login di server. Contoh di getServerSideProps:
//   const auth = await requireUser(context); if (auth.redirect) return auth
//   const { supabase, claims } = auth
import { createClient } from './server'

export async function requireUser(context, loginPath = '/masuk') {
  const supabase = createClient(context.req, context.res)
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims) {
    return {
      redirect: {
        destination: `${loginPath}?alasan=sesi-habis&next=${encodeURIComponent(context.resolvedUrl)}`,
        permanent: false,
      },
    }
  }
  return { supabase, claims: data.claims }
}
