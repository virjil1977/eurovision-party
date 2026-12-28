import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import { codiceDi } from '../lib/errori'
import { classificaFinale, finaleCominciata, primiSette } from '../lib/ufficiale'

/** Ogni quanto si legge la pagina, in millisecondi; ricevuta la classifica basta controllare se la correggono. */
const OGNI = 20_000
const DOPO = 60_000

export type Lettura =
  | { a: 'spento' | 'preparazione' | 'presto' | 'aspetta' | 'conferma' | 'errore' }
  | { a: 'manca'; paese: string }
  | { a: 'ricevuta'; quando: string }

export interface Ufficiale {
  /** null finché non si sa, o quando non serve più: a show partito e a serata conclusa. */
  lettura: Lettura | null
  /** Subito, senza aspettare il prossimo giro: dopo aver acceso, spento o salvato a mano. */
  rileggi: () => void
}

/**
 * Legge la classifica ufficiale e la salva, da qualunque pagina della regia. Serve la stessa classifica in due letture di
 * fila: la prima potrebbe essere una pagina a metà. La accende la regia a fine serata; la spegne chi salva a mano, anche da un altro dispositivo.
 */
export function useUfficiale(api: Api, edizione: MiaEdizione | null): Ufficiale {
  const [lettura, setLettura] = useState<Lettura | null>(null)
  const [giro, setGiro] = useState(0)
  const prima = useRef<string | null>(null)
  const { id, anno, prova, stato, in_rivelazione: show } = edizione ?? {}
  const serve = id !== undefined && stato !== 'conclusa' && !show

  useEffect(() => {
    if (!serve) return setLettura(null)
    let finito = false
    let orologio: ReturnType<typeof setTimeout>

    async function leggi(): Promise<Lettura | null> {
      if ((await api.showVista(id!)).fase !== 'fermo') return null
      const { risultato, risultato_auto: acceso, risultato_letto: quando } = await api.segreti(id!)
      if (!acceso) return { a: 'spento' }
      if (stato !== 'in_corso') return { a: 'preparazione' }
      if (!finaleCominciata(anno!, new Date())) return { a: 'presto' }
      const ricevuta: Lettura | null = quando ? { a: 'ricevuta', quando } : null
      let paesi: string[] | null
      try {
        paesi = classificaFinale(await api.paginaFinale(anno!))
      } catch {
        return ricevuta ?? { a: 'errore' }
      }
      if (!paesi) {
        prima.current = null
        return ricevuta ?? { a: 'aspetta' }
      }
      const trovati = primiSette(paesi, await api.canzoni(id!), prova!)
      if ('manca' in trovati) return ricevuta ?? { a: 'manca', paese: trovati.manca }
      const sette = trovati.sette.join()
      if (ricevuta && sette === risultato?.join()) return ricevuta
      if (sette !== prima.current) {
        prima.current = sette
        return ricevuta ?? { a: 'conferma' }
      }
      if (finito) return null
      await api.risultatoAutomatico(id!, trovati.sette)
      const { risultato_letto: ora } = await api.segreti(id!)
      return ora ? { a: 'ricevuta', quando: ora } : { a: 'spento' }
    }

    async function gira() {
      let nuova: Lettura | null
      try {
        nuova = await leggi()
      } catch (e) {
        // A show partito non si cambia più nulla; per il resto si riprova.
        nuova = codiceDi(e) === 'show_iniziato' ? null : { a: 'errore' }
      }
      if (finito) return
      setLettura(nuova)
      // Da spenta non legge più nulla, finché non la si accende.
      if (nuova && !['spento', 'preparazione'].includes(nuova.a)) {
        orologio = setTimeout(() => void gira(), nuova.a === 'ricevuta' ? DOPO : OGNI)
      }
    }
    void gira()
    return () => {
      finito = true
      clearTimeout(orologio)
    }
  }, [api, serve, id, anno, prova, stato, giro])

  const rileggi = useCallback(() => setGiro((n) => n + 1), [])
  const mostrata = serve ? lettura : null
  return useMemo(() => ({ lettura: mostrata, rileggi }), [mostrata, rileggi])
}
