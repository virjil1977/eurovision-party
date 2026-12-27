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
  const arrivo = useArrivo(finale)
  const righe = arrivo ? primaDi(finale.righe, arrivo) : finale.righe
  const corrente = finale.righe.find((r) => r.id === finale.corrente && r.unito)
  return (
    <div className={righe.length > IN_COLONNA ? 'scena larga' : 'scena'}>
      <h1>La classifica della serata</h1>
      <div className="aggiunta" aria-live="polite">
        {corrente ? <ChiSiAggiunge key={corrente.id} api={api} riga={corrente} /> : <p>Uno alla volta si aggiungono i punti dei piatti.</p>}
      </div>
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
      <div className="totale">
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

interface Arrivo {
  chi: string
  /** Le persone nell'ordine di un attimo prima. */
  ordine: string[]
}

/**
 * Chi si è appena unito, finché se ne legge la somma. Conta il passo appena fatto: se lo schermo si apre a metà o si
 * torna indietro non arriva nessuno.
 */
function useArrivo({ righe, corrente }: NonNullable<VistaShow['finale']>): Arrivo | null {
  const uniti = righe.filter((r) => r.unito).length
  const adesso = { uniti, ordine: righe.map((r) => r.id), arrivo: null }
  const [visto, setVisto] = useState<{ uniti: number; ordine: string[]; arrivo: Arrivo | null }>(adesso)
  let { arrivo } = visto
  if (uniti !== visto.uniti) {
    arrivo = uniti > visto.uniti && corrente && !animazioniRidotte() ? { chi: corrente, ordine: visto.ordine } : null
    setVisto({ ...adesso, arrivo })
  }
  useEffect(() => {
    if (!arrivo) return
    const orologio = setTimeout(() => setVisto((v) => ({ ...v, arrivo: null })), SPOSTA)
    return () => clearTimeout(orologio)
  }, [arrivo])
  return arrivo
}

/** La classifica di un attimo prima: chi arriva ha ancora i soli punti Eurovision, e i pari merito restano nel loro ordine. */
function primaDi(righe: RigaUnione[], { chi, ordine }: Arrivo): RigaUnione[] {
  const prima = righe.map((r) => (r.id === chi ? { ...r, unito: false, puntiGioco2: null, punti: r.puntiTop5 ?? 0 } : r))
  return prima
    .map((r) => ({ ...r, posto: 1 + prima.filter((altri) => altri.punti > r.punti).length }))
    .sort((a, b) => a.posto - b.posto || ordine.indexOf(a.id) - ordine.indexOf(b.id))
}
