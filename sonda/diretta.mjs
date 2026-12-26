// Usa e getta: scrittura da un collegamento -> arrivo sull'altro, 20 volte.
import { createClient } from '@supabase/supabase-js'
process.loadEnvFile('.env')
const nuovo = () => createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_KEY, { auth: { persistSession: false } })
const a = nuovo(), b = nuovo(), c = nuovo()
const { data, error } = await a.auth.signInAnonymously({ options: { data: { prova: true } } })
if (error) throw error
await b.auth.setSession(data.session)
await c.auth.signInAnonymously({ options: { data: { prova: true } } })
const attese = new Map(); let intrusi = 0
const ascolta = (cl, fn) => new Promise((ok, no) => cl.channel('x').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sonda_ospiti' }, fn).subscribe((s, e) => { if (s === 'SUBSCRIBED') ok(); else if (s !== 'CLOSED') no(e ?? s) }))
await ascolta(b, (m) => attese.get(m.new.n)?.())
await ascolta(c, () => intrusi++)
await new Promise((r) => setTimeout(r, 3000))
const tempi = []; let persi = 0
for (let i = 0; i < 20; i++) {
  const t = performance.now()
  const arrivo = new Promise((ok) => { attese.set(i, () => ok(true)); setTimeout(() => ok(false), 8000) })
  const r = await a.from('sonda_ospiti').insert({ n: i }); if (r.error) throw r.error
  if (await arrivo) tempi.push(Math.round(performance.now() - t)); else persi++
}
tempi.sort((x, y) => x - y)
const altrui = await c.from('sonda_ospiti').select('n')
console.log({ ricevuti: tempi.length, persi, mediana: tempi[tempi.length >> 1], max: tempi.at(-1), righeAltruiLette: altrui.data?.length, avvisiAltruiRicevuti: intrusi })
process.exit(0)
