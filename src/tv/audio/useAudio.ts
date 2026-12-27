import { useCallback, useEffect, useRef, useState } from 'react'
import type { MiaEdizione, VistaShow } from '../../api/tipi'
import { ULTIMI_PUNTI } from '../Scena'
import { Impianto } from './impianto'
import type { Base } from './musica'
import { scena, suoniDelPasso, type Evento } from './passi'
import { DURATA, RULLO, VINCITORE } from './suoni'

/** Ciò che la TV sta mostrando: vedi useSpettacolo. */
interface InScena {
  edizione: MiaEdizione
  vista: VistaShow
}

/** Quando ascoltare che cosa: l'annuncio del vincitore e il rullo contano dagli ultimi punti, come in Scena. */
type Finale = 'lontano' | 'rullo' | 'podio' | 'festa'
/** La musica della festa entra sotto gli ultimi applausi, in millisecondi dal podio. */
const SOTTO_GLI_APPLAUSI = (DURATA.podio - 4) * 1000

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
  const lingua = edizione?.audio_lingua
  useEffect(() => {
    if (anno && lingua) impianto?.presenta(anno, lingua)
  }, [impianto, anno, lingua])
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

  const inShow = vista !== undefined && vista.fase !== 'fermo'
  const finito = inShow && vista.top5Finito && !!vista.top5?.classifica.length
  /** L'edizione di cui si è visto lo show ancora in corso: solo allora il podio è una novità. */
  const seguita = useRef<string | null>(null)
  useEffect(() => {
    if (!finito) {
      seguita.current = inShow ? id : null
      setFinale('lontano')
      return
    }
    if (seguita.current !== id) {
      setFinale('festa')
      return
    }
    const fra = (quando: number, quale: 'vincitore' | 'rullo' | 'podio') =>
      setTimeout(() => {
        if (quale !== 'vincitore') setFinale(quale)
        altoparlanti.current?.suona([{ suono: quale, tra: 0 }])
      }, quando)
    const orologi = [fra(ULTIMI_PUNTI - (RULLO + VINCITORE) * 1000, 'vincitore'), fra(ULTIMI_PUNTI - RULLO * 1000, 'rullo'), fra(ULTIMI_PUNTI, 'podio')]
    orologi.push(setTimeout(() => setFinale('festa'), ULTIMI_PUNTI + SOTTO_GLI_APPLAUSI))
    return () => orologi.forEach(clearTimeout)
  }, [id, inShow, finito])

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
