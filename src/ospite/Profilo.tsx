import { useCallback, useEffect } from 'react'
import type { Api, MiaEdizione, Persona, RigaGenerale } from '../api/tipi'
import { messaggio } from '../lib/errori'
import { Attesa } from '../ui/Attesa'
import { Raggiera } from '../ui/Raggiera'
import { Ritratto } from '../ui/Ritratto'
import { Punteggio } from '../ui/Variazione'
import { AvvisoVoto } from './AvvisoVoto'
import { FotoProfilo } from './FotoProfilo'
import { Nickname } from './Nickname'
import type { Schermata } from './sezioni'
import { faseTop5, invitoAlloShow, invitoAlVoto, quanteScelte, statoTop5, vistaDi } from './statoTop5'
import { useSerata, useTenuto } from './useSerata'

interface Pass {
  io: Persona
  punteggio: RigaGenerale | null
}

async function leggiPass(api: Api): Promise<Pass | null> {
  const [io, generale] = await Promise.all([api.mioProfilo(), api.classificaGenerale()])
  return io && { io, punteggio: generale.find((riga) => riga.persona === io.id) ?? null }
}

export function Profilo(schermata: Schermata) {
  const { api, chiamato } = schermata
  const { leggi: leggiTenendo, scorda } = useTenuto(leggiPass)
  const leggi = useCallback(async (daApi: Api, edizione: MiaEdizione) => {
    const [pass, vista] = await Promise.all([leggiTenendo(daApi, edizione), vistaDi(daApi, edizione)])
    return pass && { ...pass, vista }
  }, [leggiTenendo])
  const { serata, voto, errore, rileggi } = useSerata(schermata, leggi)
  const nickname = serata?.resto.io.nome
  useEffect(() => {
    if (nickname) chiamato(nickname)
  }, [nickname, chiamato])
  if (!serata) return <Attesa errore={errore} riprova={() => void rileggi()} />
  const { edizione, resto: { io, vista, punteggio }, salvato, archivio } = serata
  const fase = faseTop5(edizione, vista)
  const scelti = quanteScelte(salvato)
  const invito = invitoAlVoto(fase, scelti)
  const show = invitoAlloShow(fase, edizione)
  const avvisi = avvisiDelMomento(edizione)
  const cambiato = () => {
    scorda()
    return rileggi()
  }

  return (
    <main className="affiancati">
      <div className="presentazione">
        <h1 className="titolone">Ciao, {io.nome}!</h1>
        {errore && <p className="errore" role="alert">{messaggio(errore)}</p>}
        {avvisi.length > 0 && (
          <ul className="avvisi" aria-label="Avvisi">{avvisi.map((testo) => <li key={testo}>{testo}</li>)}</ul>
        )}
        <AvvisoVoto voto={voto} archivio={archivio} />
        <p>{statoTop5(fase, edizione.anno, scelti)}</p>
        <div className="scelta">
          {show && <a className="bottone" href="#/show">{show}</a>}
          {invito && <a className="bottone" href="#/vota">{invito}</a>}
          <a className="bottone contorno" href="#/canzoni">Ascolta le canzoni</a>
        </div>
      </div>
      <div className="palco">
        <Raggiera />
        <section className="scheda pass" aria-label="Il tuo pass">
          <Ritratto api={api} persona={io} lato={208} />
          <Chi persona={io} edizione={edizione} />
          <MioPunteggio riga={punteggio} />
          <FotoProfilo api={api} haFoto={io.foto !== null} cambiata={cambiato} />
          <Nickname api={api} nickname={io.nome} cambiato={cambiato} />
          <p className="nota">Per rientrare servono questo nickname e il tuo PIN.</p>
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
      <strong>{persona.nome}</strong>
    </div>
  )
}

function MioPunteggio({ riga }: { riga: RigaGenerale | null }) {
  if (!riga) return <p className="punteggio">Il tuo punteggio arriva dopo la prima serata</p>
  const { punteggio, variazione, anni } = riga
  return (
    <div className="punteggio">
      <span>Il tuo punteggio</span>
      <strong data-testid="punteggio">
        <Punteggio punteggio={punteggio} variazione={variazione} />
      </strong>
      {anni.length > 0 && <span>{anni.map((a) => `${a.anno}: ${a.posto_top5}° posto`).join(', ')}</span>}
    </div>
  )
}
