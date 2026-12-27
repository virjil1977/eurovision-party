import { useEffect, useState } from 'react'
import type { Api, RigaUnione, VistaShow } from '../api/tipi'
import { Ritratto } from '../ui/Ritratto'
import { Anello } from './Anello'
import { animazioniRidotte } from './audio/useAudio'
import { Classifica, IN_COLONNA } from './Classifica'
import { spostamento } from './commento'
import { larghezza } from './larghezza'

/** Quanto si legge la somma prima che la riga si muova. */
export const SPOSTA = 2_000

/** L'unione dei due giochi: dai punti Eurovision dei presenti, a uno a uno si aggiungono quelli dei piatti. */
export function Unione({ api, finale }: { api: Api; finale: NonNullable<VistaShow['finale']> }) {
  const inArrivo = useInArrivo(finale)
  const righe = inArrivo ? primaDi(finale.righe, inArrivo) : finale.righe
  const corrente = finale.righe.find((r) => r.id === finale.corrente && r.unito)
  return (
    <div className={righe.length > IN_COLONNA ? 'scena larga' : 'scena'}>
      <h1>La classifica della serata</h1>
      {corrente ? <ChiSiAggiunge key={corrente.id} api={api} riga={corrente} /> : <p>Uno alla volta si aggiungono i punti dei piatti.</p>}
      <Classifica
        api={api} ferma evidenza={corrente?.id}
        righe={righe.map((r) => ({
          ...r, punti: r.unito ? r.punti : r.puntiTop5, freccia: r.puntiTop5 === null ? null : r.unito ? <Freccia {...r} /> : <span className="freccia" />,
        }))}
      />
    </div>
  )
}

function ChiSiAggiunge({ api, riga }: { api: Api; riga: RigaUnione }) {
  const { nome, presente, puntiTop5, puntiGioco2, punti } = riga
  const somma = `${puntiTop5} + ${puntiGioco2} = ${punti}`
  return (
    <section className="concorrente unito" aria-label="Chi si aggiunge">
      <div className="chi">
        <h2 style={larghezza(nome)}>{nome}</h2>
        <Anello presente={presente} etichetta><Ritratto api={api} persona={riga} lato={96} /></Anello>
      </div>
      <div className="totale" aria-live="polite">
        {puntiTop5 === null ? <strong>{punti} punti</strong> : (
          <>
            <strong aria-hidden="true" style={larghezza(somma)}>{somma}</strong>
            <span className="solo-voce">{puntiTop5} più {puntiGioco2} uguale {punti}</span>
            <span>{spostamento(riga)}</span>
          </>
        )}
      </div>
    </section>
  )
}

/** Di quanti posti si è mosso dalla partenza. */
function Freccia({ partenza, posto }: RigaUnione) {
  const di = partenza - posto
  return (
    <span className={di > 0 ? 'freccia su' : di < 0 ? 'freccia giu' : 'freccia'}>
      <span aria-hidden="true">{di > 0 ? `▲${di}` : di < 0 ? `▼${-di}` : '='}</span>
      <span className="solo-voce">{spostamento({ partenza, posto })}</span>
    </span>
  )
}

/** Chi si è appena unito, finché se ne legge la somma. Se lo schermo si apre a metà o si torna indietro, nessuno. */
function useInArrivo({ righe, corrente }: NonNullable<VistaShow['finale']>): string | null {
  const uniti = righe.filter((r) => r.unito).length
  const [arrivati, setArrivati] = useState(uniti)
  useEffect(() => {
    if (uniti <= arrivati) return setArrivati(uniti)
    const orologio = setTimeout(() => setArrivati(uniti), SPOSTA)
    return () => clearTimeout(orologio)
  }, [uniti, arrivati])
  return uniti > arrivati && !animazioniRidotte() ? corrente : null
}

/** La classifica di un attimo prima: chi è in arrivo ha ancora i soli punti Eurovision. */
function primaDi(righe: RigaUnione[], inArrivo: string): RigaUnione[] {
  const prima = righe.map((r) => (r.id === inArrivo ? { ...r, unito: false, puntiGioco2: null, punti: r.puntiTop5 ?? 0 } : r))
  return prima
    .map((r) => ({ ...r, posto: 1 + prima.filter((altri) => altri.punti > r.punti).length }))
    .sort((a, b) => a.posto - b.posto || a.nome.localeCompare(b.nome, 'it'))
}
