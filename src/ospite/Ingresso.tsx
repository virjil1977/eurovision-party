import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Api } from '../api/tipi'
import { codiceDi, messaggio } from '../lib/errori'
import { erroreNickname } from '../lib/nomi'
import { Campo, CampoPin } from '../ui/Campo'
import { Raggiera } from '../ui/Raggiera'
import { Logo } from '../ui/Simbolo'
import { haFotocamera, Scansione } from './Scansione'

type Nome = 'codice' | 'nome' | 'cognome' | 'nickname' | 'pin' | 'ripetuto'
type Errori = Partial<Record<Nome | 'generale', string>>
/** Nell'ordine in cui stanno sulla pagina. */
const CAMPI = ['codice', 'nome', 'cognome', 'nickname', 'pin', 'ripetuto'] as const satisfies Nome[]

interface Proprieta {
  api: Api
  /** Dal link o dal QR; null se va scritto a mano. */
  codice: string | null
  /** Chi è già collegato a questo telefono, se apre un invito nuovo. */
  persona: { nome: string; cognome: string } | null
  entrato: (codice: string, edizione: string) => void
  /** Solo per chi è già collegato: lascia perdere l'invito. */
  rimanda: () => void
}

export function Ingresso({ api, codice, persona, entrato, rimanda }: Proprieta) {
  const [valori, setValori] = useState<Record<Nome, string>>({
    // Il nickname si lascia vuoto, che non cambia quello che c'è: `persona` può averne uno vecchio.
    codice: codice ?? '', nome: persona?.nome ?? '', cognome: persona?.cognome ?? '', nickname: '', pin: '', ripetuto: '',
  })
  const [chiedeCodice, setChiedeCodice] = useState(!codice)
  // Il database dice se il nome è nuovo (sceglie un PIN) o esiste già (scrive il suo).
  const [pin, setPin] = useState<'nuovo' | 'esistente' | null>(null)
  const [errori, setErrori] = useState<Errori>({})
  const [attesa, setAttesa] = useState(false)
  const inCorso = useRef(false)

  const [scansiona, setScansiona] = useState(false)
  const [guasto, setGuasto] = useState<string | null>(null)

  const campi = useRef<Partial<Record<Nome | 'scansiona' | 'entra', HTMLElement | null>>>({})
  const [fuoco, setFuoco] = useState<{ su: keyof typeof campi.current } | null>(null)
  useEffect(() => {
    if (fuoco) campi.current[fuoco.su]?.focus()
  }, [fuoco])

  const campo = (nome: Nome) => ({
    value: valori[nome],
    errore: errori[nome],
    campo: (elemento: HTMLInputElement | null) => void (campi.current[nome] = elemento),
    cambia: (valore: string) => {
      setValori((v) => ({ ...v, [nome]: valore }))
      setErrori(({ [nome]: _, generale: __, ...altri }) => altri)
      // Un altro nome è un'altra persona: il PIN si richiede da capo.
      if (nome === 'nome' || nome === 'cognome') chiediPin(null)
    },
  })

  function chiediPin(quale: typeof pin) {
    setPin(quale)
    setValori((v) => ({ ...v, pin: '', ripetuto: '' }))
  }

  function chiudiScansione(su: keyof typeof campi.current) {
    setScansiona(false)
    setFuoco({ su })
  }

  function letto(codice: string) {
    campo('codice').cambia(codice)
    // Il PIN c'è solo se è già stato chiesto.
    const presenti = CAMPI.filter((nome) => nome !== 'codice' && (nome === 'pin' ? pin : nome === 'ripetuto' ? pin === 'nuovo' : true))
    chiudiScansione(presenti.find((nome) => !valori[nome].trim()) ?? 'entra')
  }

  function mostraErrori(nuovi: Errori) {
    setErrori(nuovi)
    const primo = CAMPI.find((nome) => nuovi[nome])
    if (primo) setFuoco({ su: primo })
  }

  function controlla(): Errori {
    const e: Errori = {}
    if (!valori.codice.trim()) e.codice = 'Scrivi il codice o inquadra il QR.'
    if (!valori.nome.trim()) e.nome = 'Scrivi il tuo nome per entrare.'
    if (!valori.cognome.trim()) e.cognome = 'Scrivi il tuo cognome per entrare.'
    const nickname = erroreNickname(valori.nickname)
    if (nickname) e.nickname = nickname
    if (pin && valori.pin.length !== 4) e.pin = 'Il PIN è di 4 cifre.'
    else if (pin === 'nuovo' && valori.pin !== valori.ripetuto) e.ripetuto = 'I due PIN non coincidono'
    return e
  }

  async function invia(evento: FormEvent) {
    evento.preventDefault()
    if (inCorso.current) return
    setScansiona(false)
    setGuasto(null)
    const sbagliati = controlla()
    mostraErrori(sbagliati)
    if (Object.keys(sbagliati).length) return

    inCorso.current = true
    setAttesa(true)
    try {
      const scritto = valori.codice.trim()
      const { esito, edizione } = await api.entra(
        scritto, valori.nome.trim(), valori.cognome.trim(), pin ? valori.pin : undefined,
        valori.nickname.trim() || undefined,
      )
      if (esito === 'ok') entrato(scritto, edizione!)
      else if (esito === 'pin_da_creare' || esito === 'pin_richiesto') {
        chiediPin(esito === 'pin_da_creare' ? 'nuovo' : 'esistente')
        setFuoco({ su: 'pin' })
      } else if (esito === 'pin_errato') {
        // Anche da «nuovo»: nel frattempo qualcuno ha preso quel nome.
        chiediPin('esistente')
        mostraErrori({ pin: messaggio(esito) })
      } else if (esito === 'codice_errato') {
        setChiedeCodice(true)
        mostraErrori({ codice: messaggio(esito) })
      } else mostraErrori({ generale: messaggio(esito) })
    } catch (errore) {
      // I dati restano scritti: riprovare è sicuro anche se la risposta si è persa a metà.
      mostraErrori({ generale: messaggio(codiceDi(errore)) })
    } finally {
      inCorso.current = false
      setAttesa(false)
    }
  }

  return (
    <main className="affiancati">
      <div className="presentazione">
        <Logo lato={72} />
        <h1 className="titolone festa">Eurovision Party</h1>
        <p>Scrivi nome e cognome, ascolta le canzoni e indovina i primi 5 della finale.</p>
      </div>
      <div className="palco">
        <Raggiera />
        <form className="scheda" noValidate onSubmit={invia}>
          <h2>Entra alla festa</h2>
          {chiedeCodice && (
            <div className="codice-o-qr">
              <p className="nota">Alla festa inquadra il QR. Da casa scrivi il codice che ti ha dato la regia.</p>
              <Campo
                {...campo('codice')} etichetta="Codice" autoComplete="off" autoCapitalize="characters"
                autoCorrect="off" spellCheck={false} maxLength={20}
              />
              {scansiona && (
                <Scansione
                  letto={letto} annulla={() => chiudiScansione('scansiona')}
                  guasta={(spiegazione) => {
                    setGuasto(spiegazione)
                    chiudiScansione('codice')
                  }}
                />
              )}
              {!scansiona && haFotocamera() && (
                <button
                  type="button" className="bottone contorno" aria-disabled={attesa}
                  ref={(elemento) => void (campi.current.scansiona = elemento)}
                  onClick={() => {
                    if (inCorso.current) return
                    setGuasto(null)
                    setScansiona(true)
                  }}
                >
                  Scansiona il QR
                </button>
              )}
              {guasto && <p className="errore" role="alert">{guasto}</p>}
            </div>
          )}
          <Campo {...campo('nome')} etichetta="Nome" autoComplete="given-name" autoCapitalize="words" maxLength={40} />
          <Campo
            {...campo('cognome')} etichetta="Cognome" autoComplete="family-name" autoCapitalize="words" maxLength={40}
          />
          <Campo {...campo('nickname')} etichetta="Nickname (facoltativo)" autoComplete="nickname" />
          {pin && (
            <>
              <p className="nota" role="status">
                {messaggio(pin === 'nuovo' ? 'pin_da_creare' : 'pin_richiesto')}
              </p>
              <CampoPin {...campo('pin')} etichetta={pin === 'nuovo' ? 'Scegli un PIN' : 'PIN'} />
              {pin === 'nuovo' && <CampoPin {...campo('ripetuto')} etichetta="Ripeti il PIN" />}
            </>
          )}
          {errori.generale && <p className="errore" role="alert">{errori.generale}</p>}
          <button
            type="submit" className="bottone" aria-disabled={attesa}
            ref={(elemento) => void (campi.current.entra = elemento)}
          >
            {attesa ? 'Un momento…' : 'Entra'}
          </button>
          {persona && <button type="button" className="bottone testo" onClick={rimanda}>Non ora</button>}
          <p className="nota">
            Foto e classifica le vede solo chi partecipa alla serata; nella classifica generale compaiono nome,
            nickname e punteggio.
          </p>
        </form>
      </div>
    </main>
  )
}
