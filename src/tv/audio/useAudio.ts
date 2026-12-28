import { useCallback, useEffect, useRef, useState } from 'react'
import type { MiaEdizione, VistaShow } from '../../api/tipi'
import { ULTIMI_PUNTI, ULTIMO_PIATTO } from '../Scena'
import { Impianto } from './impianto'
import type { Base } from './musica'
import { scena, suoniDelPasso, tempiPremiazione, type Evento } from './passi'
import { DURATA, RULLO, VINCITORE } from './suoni'

/** Ciò che la TV sta mostrando: vedi useSpettacolo. */
interface InScena {
  edizione: MiaEdizione
  vista: VistaShow
}

/** Quando ascoltare che cosa: l'annuncio del vincitore e il rullo contano dagli ultimi punti, o dall'ultimo piatto, come in Scena. */
type Finale = 'lontano' | 'rullo' | 'podio' | 'festa'
/** La musica della festa entra sotto gli ultimi applausi, in millisecondi dal podio. */
const SOTTO_GLI_APPLAUSI = (DURATA.podio - 4) * 1000
/** Sul podio della serata, dopo la prima ovazione: in millisecondi dal podio. */
const ACCLAMAZIONI = [11_000, 16_000, 23_000]

/**
 * I suoni della TV: seguono la vista, mai il disegno della pagina, e obbediscono agli interruttori dell'edizione.
 * Tutto comincia da `attiva`, da chiamare in un clic. Dove il browser non sa suonare la TV resta muta e basta.
 */
export function useAudio(inScena: InScena | null) {
  const [impianto, setImpianto] = useState<Impianto | null>(null)
  const [acceso, setAcceso] = useState(false)
  const [finale, setFinale] = useState<Finale>('lontano')
  const altoparlanti = useRef<Impianto | null>(null)

  const { edizione, vista } = inScena ?? {}
  const id = edizione?.id ?? null
  const effetti = edizione?.audio_effetti ?? false
  const musica = edizione?.audio_musica ?? false
  const voce = edizione?.audio_voce ?? false
  const base = edizione && vista ? baseDi(edizione, vista, finale, effetti) : null
  // Prima degli effetti: se arrivano insieme, un interruttore spento vale già per questo passo.
  useEffect(() => {
    altoparlanti.current = impianto
    impianto?.regola(effetti, voce, base, musica)
  }, [impianto, effetti, voce, base, musica])
  const anno = edizione?.anno
  useEffect(() => {
    if (anno) impianto?.presenta(anno)
  }, [impianto, anno])
  useEffect(() => () => impianto?.chiudi(), [impianto])

  const prima = useRef<InScena | null>(null)
  useEffect(() => {
    const vecchia = prima.current?.edizione.id === inScena?.edizione.id ? prima.current?.vista ?? null : null
    if (inScena && !(vecchia && scena(vecchia) === scena(inScena.vista))) {
      altoparlanti.current?.interrompi()
      altoparlanti.current?.suona(suoniDelPasso(vecchia, inScena.vista, animazioniRidotte()))
    }
    prima.current = inScena
  }, [inScena])

  const fase = vista?.fase ?? 'fermo'
  /** Se arriva un podio, dell'Eurovision o della serata. */
  const finito = !!vista && !!(vista.piatti ? vista.piattiFinito && vista.piatti.classifica.length : vista.top5Finito && vista.top5?.classifica.length)
  const ultima = useRef(vista)
  ultima.current = vista
  /** L'edizione e il gioco che si è visto ancora in corso: solo allora il podio è una novità, e non lo è tornandoci da un altro gioco. */
  const seguita = useRef<string | null>(null)
  useEffect(() => {
    const gioco = `${id}|${fase}`
    if (!finito) {
      seguita.current = fase === 'fermo' ? null : gioco
      setFinale('lontano')
      return
    }
    if (seguita.current !== gioco) {
      setFinale('festa')
      return
    }
    const fra = (quando: number, quale: 'vincitore' | 'rullo' | 'podio') =>
      setTimeout(() => {
        if (quale !== 'vincitore') setFinale(quale)
        altoparlanti.current?.suona([{ suono: quale, tra: 0 }])
      }, quando)
    const piatti = ultima.current?.piatti
    const attesa = piatti ? ULTIMO_PIATTO + tempiPremiazione(piatti.classifica).podio * 1000 : ULTIMI_PUNTI
    const orologi = [fra(attesa - RULLO * 1000, 'rullo'), fra(attesa, 'podio')]
    // L'annuncio nomina l'Eurovision: per la serata no.
    if (fase === 'top5') orologi.push(fra(attesa - (RULLO + VINCITORE) * 1000, 'vincitore'))
    // Alla fine della serata la festa parte con il podio, e il pubblico torna a farsi sentire.
    else orologi.push(...ACCLAMAZIONI.map((tra) => setTimeout(() => altoparlanti.current?.suona([{ suono: 'applausi', tra: 0 }]), attesa + tra)))
    orologi.push(setTimeout(() => setFinale('festa'), attesa + (piatti ? 0 : SOTTO_GLI_APPLAUSI)))
    return () => orologi.forEach(clearTimeout)
  }, [id, fase, finito])

  const attiva = useCallback(() => {
    try {
      const nuovo = altoparlanti.current ?? new Impianto(setAcceso)
      altoparlanti.current = nuovo
      setImpianto(nuovo)
      nuovo.riprendi()
    } catch {
      // Nessuna uscita audio: si resta in silenzio.
    }
  }, [])

  /** Per i suoni che seguono la scena e non un passo dello show. */
  const suona = useCallback((eventi: Evento[]) => altoparlanti.current?.suona(eventi), [])

  const serve = !edizione || (edizione.stato !== 'conclusa' && (effetti || musica || voce))
  return { daAttivare: 'AudioContext' in window && !acceso && serve, attiva, suona, festa: acceso && musica && base === 'festa' }
}

export const animazioniRidotte = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * A serata aperta quella leggera, durante lo show quella tesa, che tace dal rullo; dopo gli applausi del podio quella
 * della festa, che resta finché resta il podio, anche a serata salvata. Senza effetti non ci sono applausi da aspettare.
 */
function baseDi({ stato }: MiaEdizione, { fase }: VistaShow, finale: Finale, effetti: boolean): Base | null {
  if (fase !== 'fermo' && (finale === 'festa' || (finale === 'podio' && !effetti))) return 'festa'
  if (stato !== 'in_corso') return null
  if (fase === 'fermo') return 'vigilia'
  return finale === 'lontano' ? 'show' : null
}
