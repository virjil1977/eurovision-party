// Usa e getta: verifica dei collegamenti (Fase L), da cancellare a fine Task 2.
import { createClient } from '@supabase/supabase-js'

const nuovo = (storageKey) =>
  createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY, { auth: { storageKey } })
const $ = (id) => document.getElementById(id)
const esiti = $('esiti')
esiti.textContent = ''
const riga = (bene, testo) => {
  const li = document.createElement('li')
  li.textContent = `${bene ? '✅' : '❌'} ${testo}`
  esiti.append(li)
}

const mostra = (passo) => { $('passo').textContent = passo }
const ospite = nuovo('sonda-ospite')
const host = nuovo('sonda-host')

async function provaOspite() {
  let { data: { session } } = await ospite.auth.getSession()
  if (!session) {
    const { data, error } = await ospite.auth.signInAnonymously({ options: { data: { prova: true } } })
    if (error) return riga(false, `Ingresso ospite: ${error.message}`)
    session = data.session
  }
  riga(true, 'Ingresso come ospite')

  const n = Math.floor(Math.random() * 1e6)
  const scritto = await ospite.from('sonda_ospiti').insert({ n })
  riga(!scritto.error, `Scrittura${scritto.error ? ': ' + scritto.error.message : ''}`)
  const letto = await ospite.from('sonda_ospiti').select('n, uid')
  const solo = letto.data?.length > 0 && letto.data.every((r) => r.uid === session.user.id)
  riga(solo && letto.data.some((r) => r.n === n), 'Rilettura, solo dei propri dati')
  const vietato = await ospite.from('sonda_passo').update({ passo: 999 }).eq('id', 1).select()
  riga(!vietato.error && vietato.data.length === 0, "L'ospite non può cambiare il numero dell'host")

  const rileggi = async () => {
    const { data } = await ospite.from('sonda_passo').select('passo').single()
    if (data) mostra(data.passo)
  }
  await rileggi()
  let detto = false
  ospite.channel('passo')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sonda_passo' }, (m) => mostra(m.new.passo))
    .subscribe((stato) => {
      if (stato === 'SUBSCRIBED') rileggi()
      if (!detto && stato !== 'CLOSED') { detto = true; riga(stato === 'SUBSCRIBED', 'Collegamento in diretta') }
    })
}

const hostDentro = () => { $('form').hidden = true; $('avanti').hidden = false }
$('form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const dati = new FormData(e.target)
  const { error } = await host.auth.signInWithPassword({ email: dati.get('email'), password: dati.get('password') })
  $('nota').textContent = error ? `Accesso non riuscito: ${error.message}` : '✅ Sei dentro come host'
  if (!error) { e.target.reset(); hostDentro() }
})
$('avanti').addEventListener('click', async () => {
  const { data } = await host.from('sonda_passo').select('passo').single()
  const esito = await host.from('sonda_passo').update({ passo: data.passo + 1 }).eq('id', 1).select()
  $('nota').textContent = esito.data?.length === 1 ? '✅ Numero cambiato' : '❌ Numero non cambiato'
})
host.auth.getSession().then(({ data }) => data.session && hostDentro())
provaOspite().catch((e) => riga(false, `Errore: ${e.message}`))
