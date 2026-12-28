import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Api, MiaEdizione } from './api/tipi'
import { Ingresso } from './ospite/Ingresso'
import { codiceDi } from './lib/errori'
import { dimenticaInvito, giaUsato, ricordaInvito } from './ospite/invito'
import { creaInvii } from './ospite/invii'
import { creaNote, dimenticaNote } from './ospite/note'
import { ALTRE, haPiatti, segueDaCasa, SEZIONI, TUTTE, vociPer } from './ospite/sezioni'
import { useUscita } from './ospite/Uscita'
import { creaRisposte } from './ospite/useRisposte'
import { serataCorrente } from './ospite/useSerata'
import { creaVoti } from './ospite/voto'
import { sostituisci, usePercorso } from './percorso'
import { Attesa } from './ui/Attesa'
import { Pagina } from './ui/Pagina'
import { Testata } from './ui/Testata'
import { useLettura } from './ui/useLettura'

/** L'app dell'ospite: decide fra ingresso e sezioni. */
export function App({ api }: { api: Api }) {
  const { sezione, codice } = usePercorso()
  // Cambia a ogni ingresso o uscita: l'accesso si rilegge da capo.
  const [giro, setGiro] = useState(0)
  const { dati: accesso, errore, rileggi } = useLettura(
    useCallback(async () => {
      const io = await api.mioProfilo()
      return { io, mie: io ? await api.mieEdizioni() : [] }
    }, [api, giro]),
  )
  // Dopo «Esci» si torna subito all'ingresso, senza aspettare nessuna risposta.
  const [uscito, setUscito] = useState(false)
  /** Come dice l'ultima lettura delle schermate, che seguono la serata; null finché non ne arriva una. */
  const [daCasa, setDaCasa] = useState<boolean | null>(null)
  const [conPiatti, setConPiatti] = useState<boolean | null>(null)
  const letta = useCallback((edizione: MiaEdizione) => {
    setDaCasa(segueDaCasa(edizione))
    setConPiatti(haPiatti(edizione))
  }, [])
  /** Se è cambiato dopo l'ingresso. */
  const [nickname, setNickname] = useState<string | null>(null)
  const daCapo = useCallback(() => {
    setDaCasa(null)
    setConPiatti(null)
    setNickname(null)
    setGiro((g) => g + 1)
  }, [])

  // Di chi è entrato ora: chi entra dopo di lui non deve ereditarne le scelte in sospeso.
  const voti = useMemo(() => creaVoti(api), [api, giro])
  useEffect(() => (uscito ? undefined : voti.avvia()), [voti, uscito])

  const { id, Schermata } = TUTTE.find((s) => s.id === sezione) ?? SEZIONI[0]
  // Le sezioni sono pagine diverse: ognuna si apre dall'inizio.
  useEffect(() => {
    document.documentElement.scrollTop = 0
  }, [id])

  const io = uscito ? null : accesso?.io ?? null
  const persona = io?.id
  const note = useMemo(() => (persona ? creaNote(api, persona) : null), [api, persona])
  useEffect(() => note?.avvia(), [note])
  const risposte = useMemo(() => (persona ? creaRisposte(api) : null), [api, persona])
  useEffect(() => risposte?.avvia(), [risposte])
  const invii = useMemo(() => (persona ? creaInvii(api) : null), [api, persona])
  useEffect(() => invii?.avvia(), [invii])
  const uscita = useUscita(note, invii, () => {
    dimenticaInvito()
    dimenticaNote()
    setUscito(true)
    // L'Api promette di riuscire sempre: un errore qui è un difetto, e codiceDi lo annota.
    api.esci().catch(codiceDi)
  })
  const invitoInutile = accesso !== null && io !== null && codice !== null && giaUsato(codice, accesso.mie)
  useEffect(() => {
    if (invitoInutile) sostituisci('')
  }, [invitoInutile])

  if (!accesso) return <Pagina><Attesa errore={errore} riprova={() => void rileggi()} /></Pagina>

  if (!io || !note || !risposte || !invii || (codice && !invitoInutile)) {
    return (
      <Pagina>
        <Ingresso
          key={codice} api={api} codice={codice} persona={io}
          entrato={(usato, edizione) => {
            ricordaInvito(usato, edizione)
            sostituisci('')
            setUscito(false)
            daCapo()
          }}
          rimanda={() => sostituisci('')}
        />
      </Pagina>
    )
  }

  return (
    <Pagina>
      <Testata
        voci={vociPer({
          daCasa: daCasa ?? accesso.mie.some(segueDaCasa), conPiatti: conPiatti ?? haPiatti(serataCorrente(accesso.mie)),
        })}
        altre={ALTRE} attuale={id} chi={nickname ?? io.nome}
        esci={() => void uscita.chiedi()} occupato={uscita.occupato} bottone={uscita.bottone}
      />
      {uscita.domanda}
      <Schermata
        key={giro} api={api} voti={voti} note={note} risposte={risposte} invii={invii}
        fuori={daCapo} letta={letta} chiamato={setNickname}
      />
    </Pagina>
  )
}
