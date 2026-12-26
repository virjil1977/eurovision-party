import { useEffect, useRef, useState } from 'react'
import type { Api, Foto } from '../api/tipi'

const OGNI = 7000
const DOPO_UN_ERRORE = 2000
const TROPPO = 20_000

interface InScena {
  id: string
  indirizzo: string
}

/**
 * Le foto della festa, una alla volta. Il collegamento si chiede al momento di mostrarla, quindi non scade mai; una
 * foto entra solo quando è arrivata tutta, e intanto resta quella di prima.
 */
export function FotoCheScorrono({ api, foto }: { api: Api; foto: Foto[] }) {
  const [inScena, setInScena] = useState<InScena[]>([])
  const elenco = useRef(foto)
  elenco.current = foto

  useEffect(() => {
    let finito = false
    let orologio: ReturnType<typeof setTimeout>
    let attuale: string | null = null
    const viste = new Set<string>()
    async function avanti() {
      const scelta = prossima(elenco.current, viste, attuale)
      let attesa = DOPO_UN_ERRORE
      if (scelta) {
        viste.add(scelta.id)
        try {
          const indirizzo = await api.collegamentoFoto('foto', scelta.percorso)
          await arrivata(indirizzo)
          if (finito) return
          attuale = scelta.id
          // Quella di prima resta il tempo di uscire di scena.
          setInScena((prima) => [...prima.filter((f) => f.id !== scelta.id).slice(-1), { id: scelta.id, indirizzo }])
          attesa = OGNI
        } catch {
          // Si passa alla prossima.
        }
      }
      if (!finito) orologio = setTimeout(() => void avanti(), attesa)
    }
    void avanti()
    return () => {
      finito = true
      clearTimeout(orologio)
    }
  }, [api])

  // Una foto eliminata sparisce subito, anche se era in scena.
  const vive = inScena.filter((f) => foto.some((x) => x.id === f.id))
  const ultima = inScena.at(-1)
  return (
    <div className="foto-che-scorrono" aria-hidden="true">
      {vive.map((f) => (
        <img key={f.id} className={f === ultima ? 'foto-in-scena' : 'foto-in-scena esce'} src={f.indirizzo} alt="" />
      ))}
    </div>
  )
}

/** Le nuove passano davanti; viste tutte, si ricomincia. */
function prossima(foto: Foto[], viste: Set<string>, attuale: string | null): Foto | undefined {
  const nuova = foto.find((f) => !viste.has(f.id))
  if (nuova) return nuova
  viste.clear()
  return foto.find((f) => f.id !== attuale) ?? foto[0]
}

function arrivata(indirizzo: string): Promise<void> {
  return new Promise((si, no) => {
    const immagine = new Image()
    const basta = setTimeout(no, TROPPO)
    immagine.onload = () => {
      clearTimeout(basta)
      si()
    }
    immagine.onerror = () => {
      clearTimeout(basta)
      no()
    }
    immagine.src = indirizzo
  })
}
