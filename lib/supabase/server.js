// Supabase untuk getServerSideProps dan API routes. Sesi dari cookie, RLS tetap berlaku.
//   getServerSideProps(context) -> createClient(context.req, context.res)
//   API route handler(req, res) -> createClient(req, res)
import { createServerClient, serializeCookieHeader } from '@supabase/ssr'

export function createClient(req, res) {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return Object.keys(req.cookies).map((name) => ({ name, value: req.cookies[name] || '' }))
        },
        setAll(cookiesToSet, headers) {
          res.setHeader(
            'Set-Cookie',
            cookiesToSet.map(({ name, value, options }) => serializeCookieHeader(name, value, options))
          )
          if (headers) Object.entries(headers).forEach(([k, v]) => res.setHeader(k, v))
        },
      },
    }
  )
}
