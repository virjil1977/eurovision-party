import { useCallback, useEffect } from 'react'
import type { Api, MiaEdizione, Persona, RigaGenerale } from '../api/tipi'
import { messaggio } from '../lib/errori'
import { Attesa } from '../ui/Attesa'
import { Raggiera } from '../ui/Raggiera'
import { Ritratto } from '../ui/Ritratto'
import { useLettura } from '../ui/useLettura'
import { FotoProfilo } from './FotoProfilo'
import type { Schermata } from './sezioni'
import { statoTop5 } from './statoTop5'

async function leggiProfilo(api: Api) {
  const [io, mie] = await Promise.all([api.mioProfilo(), api.mieEdizioni()])
  // La serata in corso o, se non c'è, l'ultima a cui ha partecipato.
  const edizione = mie.find((e) => e.stato === 'in_corso') ?? mie[0]
  if (!io || !edizione) return { dentro: false as const }
  const [generale, voto, vista] = await Promise.all([
    api.classificaGenerale(),
    api.mioVoto(edizione.id),
    edizione.stato === 'in_corso' ? api.showVista(edizione.id) : null,
  ])
  return {
    dentro: true as const,
    io,
    edizione,
    punteggio: generale.find((riga) => riga.persona === io.id) ?? null,
    top5: statoTop5(edizione, voto, vista),
  }
}

export function Profilo({ api, fuori }: Schermata) {
  const { dati, errore, rileggi } = useLettura(useCallback(() => leggiProfilo(api), [api]))

  const daSeguire = dati?.dentro && dati.edizione.stato !== 'conclusa' ? dati.edizione.id : null
  useEffect(() => (daSeguire ? api.segui(daSeguire, () => void rileggi()) : undefined), [api, daSeguire, rileggi])

  // Nel frattempo la regia lo ha tolto o gli ha azzerato il PIN.
  const tolto = dati?.dentro === false
  useEffect(() => {
    if (tolto) fuori()
  }, [tolto, fuori])

  if (!dati?.dentro) return <Attesa errore={errore} riprova={() => void rileggi()} />
  const { io, edizione, punteggio, top5 } = dati
  const avvisi = avvisiDelMomento(edizione)

  return (
    <main className="affiancati">
      <div className="presentazione">
        <h1 className="titolone">Ciao, {io.nome}!</h1>
        {errore && <p className="errore" role="alert">{messaggio(errore)}</p>}
        {avvisi.length > 0 && (
          <ul className="avvisi" aria-label="Avvisi">{avvisi.map((testo) => <li key={testo}>{testo}</li>)}</ul>
        )}
        <p>{top5}</p>
      </div>
      <div className="palco">
        <Raggiera />
        <section className="scheda pass" aria-label="Il tuo pass">
          <Ritratto api={api} persona={io} lato={208} />
          <Chi persona={io} edizione={edizione} />
          <Punteggio riga={punteggio} />
          <FotoProfilo api={api} haFoto={io.foto !== null} cambiata={rileggi} />
        </section>
      </div>
    </main>
  )
}

function avvisiDelMomento(edizione: MiaEdizione): string[] {
  const avvisi: string[] = []
  if (edizione.in_rivelazione) {
    avvisi.push(edizione.partecipazione?.presente ? 'Lo show è iniziato: guarda la TV!' : 'Lo show è iniziato!')
  }
  if (edizione.prova) avvisi.push('Questa è una prova generale: non entra nello storico.')
  return avvisi
}

function Chi({ persona, edizione }: { persona: Persona; edizione: MiaEdizione }) {
  return (
    <div className="chi">
      <span>Concorrente {edizione.anno}, {edizione.partecipazione?.presente ? 'alla festa' : 'da casa'}</span>
      <strong>{persona.nome} {persona.cognome}</strong>
    </div>
  )
}

function Punteggio({ riga }: { riga: RigaGenerale | null }) {
  if (!riga) return <p className="punteggio">Il tuo punteggio arriva dopo la prima serata</p>
  const { punteggio, variazione, anni } = riga
  const di = Math.abs(variazione)
  return (
    <div className="punteggio">
      <span>Il tuo punteggio</span>
      <strong data-testid="punteggio">
        <span aria-hidden="true">{punteggio}</span>
        {variazione !== 0 && (
          <span aria-hidden="true" className="variazione"> {variazione > 0 ? '▲' : '▼'} {di}</span>
        )}
        <span className="solo-voce">
          {punteggio}{variazione !== 0 && `, in ${variazione > 0 ? 'crescita' : 'calo'} di ${di}`}
        </span>
      </strong>
      {anni.length > 0 && <span>{anni.map((a) => `${a.anno}: ${a.posto_top5}° posto`).join(', ')}</span>}
    </div>
  )
}
