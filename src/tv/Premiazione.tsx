import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Api, Edizione, RigaSerata } from '../api/tipi'
import { suoniPremiazione, tempiPremiazione, type Evento } from './audio/passi'
import { animazioniRidotte } from './audio/useAudio'
import { Cartello } from './Cartello'
import { Classifica, IN_COLONNA } from './Classifica'
import { vittoria } from './commento'
import { Gradini } from './Gradini'
import { larghezza } from './larghezza'

interface Proprieta {
  api: Api
  edizione: Edizione
  classifica: RigaSerata[]
  /** Falso se lo schermo si è aperto a gioco finito: allora c'è subito il podio. */
  dalVivo: boolean
  suona?: (eventi: Evento[]) => void
}

/**
 * La fine della serata: la classifica con i punti dei due giochi a tutto schermo, da cui escono a uno a uno quelli dal
 * quarto posto in giù; chi resta vola sul podio, fra i coriandoli.
 */
export function Premiazione({ api, edizione, classifica, dalVivo, suona }: Proprieta) {
  const riquadro = useRef<HTMLDivElement>(null)
  // La classifica si rilegge di continuo, ma la scena parte una volta sola.
  const allInizio = useRef({ classifica, suona })
  const [usciti, setUsciti] = useState<string[]>([])
  const [podio, setPodio] = useState(!dalVivo)
  const partenze = useRef<Map<string, DOMRect> | null>(null)

  useEffect(() => {
    if (!dalVivo) return
    const { classifica, suona } = allInizio.current
    const tempi = tempiPremiazione(classifica)
    const orologi = [
      setTimeout(() => suona?.(suoniPremiazione(classifica)), 0),
      ...[...tempi.uscite].map(([chi, tra]) => setTimeout(() => setUsciti((u) => [...u, chi]), tra * 1000)),
      setTimeout(() => {
        partenze.current = ritratti(riquadro.current)
        setPodio(true)
      }, tempi.podio * 1000),
    ]
    return () => orologi.forEach(clearTimeout)
  }, [dalVivo])

  // Ogni ritratto parte da dov'era in classifica e arriva sul suo gradino.
  useLayoutEffect(() => {
    if (!podio || !partenze.current || animazioniRidotte()) return
    for (const [chi, elemento] of elementi(riquadro.current)) {
      const da = partenze.current.get(chi)
      const a = elemento.getBoundingClientRect()
      if (!da?.width || !a.width) continue
      elemento.animate?.(
        [
          { transformOrigin: '0 0', transform: `translate(${da.x - a.x}px, ${da.y - a.y}px) scale(${da.width / a.width})` },
          { transformOrigin: '0 0', transform: 'none' },
        ],
        { duration: 1400, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
      )
    }
    partenze.current = null
  }, [podio])

  if (!classifica.length) return <Cartello titolo="Eurovision Party">Grazie a tutti!</Cartello>
  const titolo = vittoria(classifica, true)
  // Senza l'Eurovision c'è un gioco solo: basta il totale.
  const colonne = classifica[0]!.puntiTop5 === null ? null : ['Eurovision', edizione.nome_gioco2]
  // I nomi lunghi vanno a capo e chiedono una colonna più larga.
  const lungo = edizione.nome_gioco2.length > 20
  const doppia = classifica.length > IN_COLONNA
  return (
    <div ref={riquadro} className="tutta">
      {podio ? (
        <div className={dalVivo ? 'scena finale sola ricomposto' : 'scena finale sola'}>
          <h1 style={larghezza(titolo)}>{titolo}</h1>
          <Gradini api={api} classifica={classifica} />
          {dalVivo && <Coriandoli />}
        </div>
      ) : (
        <div className="scena riepilogo">
          <h1>La classifica della serata</h1>
          <div className={['tabella', doppia && 'larga', lungo && 'nome-lungo'].filter(Boolean).join(' ')}>
            {colonne && (
              <div className="intestazioni" lang="it" aria-hidden="true">
                {(doppia ? [0, 1] : [0]).map((i) => (
                  <div key={i} className="celle">{[...colonne, 'Totale'].map((c) => <span key={c}>{c}</span>)}</div>
                ))}
              </div>
            )}
            <Classifica
              api={api} ferma
              righe={classifica.map((r) => ({
                ...r, classe: usciti.includes(r.id) ? 'esce' : undefined,
                celle: colonne?.map((nome, i) => ({ nome, punti: i ? r.punti - r.puntiTop5! : r.puntiTop5! })),
              }))}
            />
          </div>
        </div>
      )}
    </div>
  )
}

const elementi = (dove: HTMLElement | null): [string, HTMLElement][] =>
  [...(dove?.querySelectorAll<HTMLElement>('[data-persona]') ?? [])]
    .flatMap((e) => [...e.querySelectorAll<HTMLElement>('.anello')].map((anello): [string, HTMLElement] => [e.dataset.persona!, anello]))
const ritratti = (dove: HTMLElement | null) => new Map(elementi(dove).map(([chi, e]) => [chi, e.getBoundingClientRect()]))

const COLORI = ['var(--magenta)', '#ffd23f', 'var(--verde)', '#ffffff', '#4d7cff']
/** Sempre gli stessi, sparsi per bene: posizione, ritardo, durata, deriva e giri. Cadono qualche volta e poi finiscono. */
const PEZZI = Array.from({ length: 90 }, (_, i) => ({
  '--dove': `${(i * 61.8) % 100}%`, '--ritardo': `${((i * 37) % 50) / 10}s`, '--cade': `${4 + ((i * 13) % 30) / 10}s`,
  '--deriva': `${((i * 29) % 21) - 10}vw`, '--giri': `${360 + ((i * 97) % 5) * 180}deg`, '--colore': COLORI[i % COLORI.length],
}) as CSSProperties)

function Coriandoli() {
  return <div className="coriandoli" aria-hidden="true">{PEZZI.map((stile, i) => <i key={i} style={stile} />)}</div>
}
