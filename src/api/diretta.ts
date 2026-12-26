import type { SupabaseClient } from '@supabase/supabase-js'

const OGNI = 3000
let numero = 0

/**
 * Chiama `quando` a ogni modifica dell'edizione, a ogni riconnessione, al ritorno in primo piano o in rete,
 * e ogni 3 secondi mentre si svela un gioco o la diretta non è collegata.
 */
export function segui(sb: SupabaseClient, edizione: string, conShow: boolean, quando: () => void): () => void {
  let finito = false
  let collegato = false
  let inShow = false
  let turno = 0

  const rileggi = () => {
    if (finito) return
    quando()
    const mio = ++turno
    void sb.from('edizioni').select('in_rivelazione').eq('id', edizione).maybeSingle().then(({ data, error }) => {
      if (!error && mio === turno) inShow = data?.in_rivelazione != null
    })
  }

  // Un nome diverso per ogni schermata: con lo stesso nome supabase-js darebbe lo stesso canale.
  // `wait`: SUBSCRIBED arriva solo quando le modifiche passano davvero, così la rilettura non ne perde.
  const canale = sb.channel(`edizione-${edizione}-${++numero}`, { config: { postgres_changes_options: { wait: true } } })
  const ascolta = (table: string, colonna: string) =>
    canale.on('postgres_changes', { event: '*', schema: 'public', table, filter: `${colonna}=eq.${edizione}` }, rileggi)
  ascolta('edizioni', 'id')
  ascolta('partecipazioni', 'edizione')
  ascolta('foto', 'edizione')
  if (conShow) ascolta('show', 'edizione')
  canale.subscribe((stato) => {
    collegato = stato === 'SUBSCRIBED'
    if (collegato) rileggi()
  })

  const inPrimoPiano = () => document.visibilityState !== 'hidden'
  const orologio = setInterval(() => {
    if (inPrimoPiano() && (inShow || !collegato)) rileggi()
  }, OGNI)
  const ritorno = () => {
    if (inPrimoPiano()) rileggi()
  }
  document.addEventListener('visibilitychange', ritorno)
  window.addEventListener('online', ritorno)

  return () => {
    finito = true
    clearInterval(orologio)
    document.removeEventListener('visibilitychange', ritorno)
    window.removeEventListener('online', ritorno)
    void sb.removeChannel(canale)
  }
}
