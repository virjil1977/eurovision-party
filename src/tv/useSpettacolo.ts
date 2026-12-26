import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { Api, MiaEdizione, VistaShow } from '../api/tipi'
import { accorpa } from '../lib/accorpa'
import { useLettura } from '../ui/useLettura'

// La diretta avvisa a ogni passo: queste riletture servono se si è interrotta senza accorgersene, a riprendersi da
// un errore e, a serata non in corso, a scoprire quella nuova.
const OGNI = 15_000
const DOPO_UN_ERRORE = 3000

export interface Spettacolo<T> {
  edizione: MiaEdizione
  vista: VistaShow
  /** Ciò che serve in più a chi guarda. */
  altro: T
}

/**
 * Ciò che lo show mostra adesso, per la TV e per chi segue da casa: si aggiorna e si riprende da solo, e un errore
 * non toglie l'ultima vista buona. `leggiAltro` va tenuta stabile.
 */
export function useSpettacolo<T>(api: Api, leggiAltro: (api: Api, edizione: MiaEdizione, vista: VistaShow) => Promise<T>) {
  const seguita = useRef<string | null>(null)
  const { dati, errore, rileggi: leggi } = useLettura(
    useCallback(async (): Promise<{ spettacolo: Spettacolo<T> | null }> => {
      const prima = seguita.current
      // Insieme, perché la TV segua il telecomando il più presto possibile. Se l'edizione è cambiata, l'esito della
      // vista di prima non interessa.
      const anticipo = prima === null ? null : api.showVista(prima)
      anticipo?.catch(() => {})
      const edizione = daMostrare(await api.mieEdizioni(), prima)
      if (!edizione) return { spettacolo: null }
      const vista = await (anticipo && edizione.id === prima ? anticipo : api.showVista(edizione.id))
      seguita.current = edizione.id
      return { spettacolo: { edizione, vista, altro: await leggiAltro(api, edizione, vista) } }
    }, [api, leggiAltro]),
  )
  const rileggi = useMemo(() => accorpa(leggi), [leggi])

  const id = dati?.spettacolo?.edizione.id ?? null
  const conclusa = dati?.spettacolo?.edizione.stato === 'conclusa'
  useEffect(() => (id && !conclusa ? api.segui(id, () => void rileggi()) : undefined), [api, id, conclusa, rileggi])
  useEffect(() => {
    const orologio = setInterval(() => {
      if (document.visibilityState !== 'hidden') void rileggi()
    }, errore ? DOPO_UN_ERRORE : OGNI)
    return () => clearInterval(orologio)
  }, [errore, rileggi])

  return {
    /** Falso finché non è arrivata la prima risposta buona. */
    pronto: dati !== null,
    /** null se non c'è nessuna edizione da mostrare. */
    spettacolo: dati?.spettacolo ?? null,
    errore,
  }
}

/** Quella in corso; se no quella che si stava già seguendo (salvata, resta il podio); se no la più recente. */
function daMostrare(edizioni: MiaEdizione[], prima: string | null): MiaEdizione | undefined {
  const recenti = [...edizioni].sort((a, b) => b.anno - a.anno || Number(a.prova) - Number(b.prova))
  return recenti.find((e) => e.stato === 'in_corso') ?? recenti.find((e) => e.id === prima) ?? recenti[0]
}
