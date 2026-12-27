import { useEffect, useState } from 'react'
import { useRitorno } from './useRitorno'

const OGNI = 5 * 60_000
const PROGRAMMA = /\/assets\/index-[\w-]+\.js/

/** Il programma indicato da una pagina: il nome cambia a ogni pubblicazione che lo modifica. */
export const programmaDi = (pagina: string) => PROGRAMMA.exec(pagina)?.[0] ?? null

/**
 * Un telefono può tenere aperta per giorni la pagina di una versione passata. Qui lo si dice, ma a ricaricare è chi
 * la usa: da sola potrebbe interrompere una foto che sta partendo.
 */
export function VersioneNuova({ ricarica = () => location.reload() }: { ricarica?: () => void }) {
  const [vecchia, setVecchia] = useState(false)
  const ritorno = useRitorno()
  useEffect(() => {
    const aperto = programmaDi(document.querySelector('script[src*="/assets/index-"]')?.getAttribute('src') ?? '')
    // Durante lo sviluppo non c'è un programma pubblicato con cui confrontarsi.
    if (!aperto || vecchia) return
    let attivo = true
    const controlla = async () => {
      try {
        const risposta = await fetch(import.meta.env.BASE_URL, { cache: 'no-store' })
        const online = risposta.ok ? programmaDi(await risposta.text()) : null
        if (attivo && online && online !== aperto) setVecchia(true)
      } catch {
        // Senza rete se ne riparla al prossimo giro.
      }
    }
    void controlla()
    const orologio = setInterval(() => void controlla(), OGNI)
    return () => {
      attivo = false
      clearInterval(orologio)
    }
  }, [ritorno, vecchia])

  if (!vecchia) return null
  return (
    <div className="versione-nuova" role="status">
      <span>C'è una versione nuova del sito.</span>
      <button type="button" onClick={ricarica}>Aggiorna</button>
    </div>
  )
}
