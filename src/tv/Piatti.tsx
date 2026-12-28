import { useEffect, useMemo, useState } from 'react'
import type { Api, Edizione, VistaShow } from '../api/tipi'
import { FotoPiatto } from '../ui/FotoPiatto'
import { Ritratto } from '../ui/Ritratto'
import { Anello } from './Anello'
import { chiEsce, primaDelPiatto, SERATA } from './audio/passi'
import { animazioniRidotte } from './audio/useAudio'
import { Classifica, IN_COLONNA } from './Classifica'
import { larghezza } from './larghezza'
import { useInArrivo } from './useInArrivo'

type VistaPiatti = NonNullable<VistaShow['piatti']>

/**
 * Il Gioco della serata. Da un lato sempre la classifica, che parte da quella Eurovision; dall'altro i piatti, uno alla
 * volta, con i cinque possibili ingredienti e, quando la regia lo svela, quello giusto. Poi si muove la classifica.
 */
export function Piatti({ api, edizione, piatti }: { api: Api; edizione: Edizione; piatti: VistaPiatti }) {
  const { numero, totale, nome, immagine, opzioni, misterioso, indovinato, vale } = piatti
  // La vista si rilegge di continuo: con lo stesso oggetto la foto non si richiede ogni volta.
  const foto = useMemo(() => ({ nome, immagine }), [nome, immagine])
  const ingresso = useIngresso(piatti)
  const inArrivo = useInArrivo(misterioso === null ? null : `${numero}`, SERATA.somma)
  const righe = ingresso !== 'in gara' ? piatti.eurovision : inArrivo ? primaDelPiatto(piatti) : piatti.classifica
  const esce = new Set(ingresso === 'escono' ? chiEsce(piatti).map((r) => r.id) : [])
  const prende = (id: string) => misterioso !== null && !inArrivo && indovinato.some((p) => p.id === id)
  return (
    <div className={righe.length > IN_COLONNA ? 'scena con-piatto larga' : 'scena con-piatto'}>
      {numero ? (
        <>
          <h1>Che cosa manca?</h1>
          <section key={numero} className="in-tavola" aria-label="Il piatto" style={larghezza(nome)}>
            <p>Piatto {numero} di {totale}</p>
            <h2>{nome}</h2>
            <FotoPiatto api={api} piatto={foto} />
            <ul className={misterioso === null ? 'ingredienti' : 'ingredienti svelate'} aria-label="Possibili ingredienti">
              {opzioni.map((testo) => (
                <li key={testo} className={testo === misterioso ? 'giusta' : undefined}>
                  {testo === misterioso && <span aria-hidden="true">✓</span>}
                  <span style={larghezza(testo)}>{testo}</span>
                  {testo === misterioso && <span className="solo-voce"> (quello giusto)</span>}
                </li>
              ))}
            </ul>
            <div className="indovini" aria-live="polite">{misterioso !== null && <Indovini api={api} persone={indovinato} />}</div>
          </section>
        </>
      ) : (
        <section className="presenta">
          <h1 style={larghezza(edizione.nome_gioco2)}>{edizione.nome_gioco2}</h1>
          <p>Si parte dalla classifica Eurovision, con i soli ospiti in gioco.</p>
          <p><strong>Arriva il primo piatto.</strong></p>
        </section>
      )}
      <Classifica
        api={api} ferma
        righe={righe.map((r) => ({
          ...r, classe: esce.has(r.id) ? 'esce' : prende(r.id) ? 'prende' : undefined,
          // Il posto c'è per tutti, così i punti restano in colonna.
          freccia: numero ? <span className="premio">{prende(r.id) && <b>+{vale}</b>}</span> : undefined,
        }))}
      />
    </div>
  )
}

/** All'avvio: prima tutta la classifica Eurovision, poi ne esce chi non gioca, poi gli altri si ricompongono. */
function useIngresso(piatti: VistaPiatti): 'tutti' | 'escono' | 'in gara' {
  const serve = !piatti.numero && chiEsce(piatti).length > 0
  const [momento, setMomento] = useState<'tutti' | 'escono' | 'in gara'>(serve && !animazioniRidotte() ? 'tutti' : 'in gara')
  useEffect(() => {
    if (!serve) return setMomento('in gara')
    const orologi = [
      setTimeout(() => setMomento((m) => (m === 'tutti' ? 'escono' : m)), SERATA.escono * 1000),
      setTimeout(() => setMomento('in gara'), SERATA.ricompone * 1000),
    ]
    return () => orologi.forEach(clearTimeout)
  }, [serve])
  return serve ? momento : 'in gara'
}

function Indovini({ api, persone }: { api: Api; persone: VistaPiatti['indovinato'] }) {
  if (!persone.length) return <p>Nessuno l'ha indovinato!</p>
  return (
    <>
      <p>L'hanno indovinato:</p>
      <ul className={persone.length > 6 ? 'folti' : undefined} aria-label="Chi l'ha indovinato">
        {persone.map((p) => (
          <li key={p.id}>
            <Anello presente={p.presente}><Ritratto api={api} persona={p} lato={36} /></Anello>
            <span>{p.nome}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
