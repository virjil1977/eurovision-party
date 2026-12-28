import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { MiaEdizione, VistaShow } from '../api/tipi'
import { Raggiera } from '../ui/Raggiera'
import type { Evento } from './audio/passi'

/** Quanto restano le scritte, in millisecondi. */
const RESTA = { apre: 9000, chiude: 8000 }
type Quale = keyof typeof RESTA

interface InScena {
  edizione: MiaEdizione
  vista: VistaShow
}

const siVota = ({ edizione }: InScena) => edizione.stato === 'in_corso' && edizione.top5_aperta

/**
 * La votazione Eurovision che si apre o si chiude mentre la TV guarda. Se la chiude l'avvio dello show parla già lui,
 * e se la serata torna in preparazione non c'è niente da annunciare.
 */
export function useAnnuncio(inScena: InScena | null): Quale | null {
  const [quale, setQuale] = useState<Quale | null>(null)
  const prima = useRef<InScena | null>(null)
  useEffect(() => {
    const vecchia = prima.current
    prima.current = inScena
    if (!inScena || inScena.edizione.stato !== 'in_corso' || inScena.vista.fase !== 'fermo') setQuale(null)
    else if (vecchia?.edizione.id === inScena.edizione.id && siVota(vecchia) !== siVota(inScena)) {
      setQuale(siVota(inScena) ? 'apre' : 'chiude')
    }
  }, [inScena])
  useEffect(() => {
    if (!quale) return
    const orologio = setTimeout(() => setQuale(null), RESTA[quale])
    return () => clearTimeout(orologio)
  }, [quale])
  return quale
}

/** A tutto schermo, sopra ciò che c'era: le lettere arrivano una alla volta mentre il presentatore legge. */
export function Annuncio({ quale, anno, suona }: { quale: Quale; anno: number; suona: (eventi: Evento[]) => void }) {
  useEffect(() => suona([{ suono: 'proclama', tra: 0.4, frase: quale }]), [quale, suona])
  const righe = quale === 'apre' ? ['Let the', 'Eurovision Song Contest', `${anno} begin!`] : ['Stop', 'Voting', 'Now']
  let n = 0
  return (
    <div className={`annuncio ${quale}`} role="status">
      <Raggiera />
      <p aria-label={righe.join(' ')}>
        {righe.map((riga) => (
          <span key={riga} className="riga-annuncio" aria-hidden="true">
            {riga.split(' ').map((parola) => (
              <span key={parola} className="parola">
                {[...parola].map((lettera, i) => <span key={i} style={{ '--n': n++ } as CSSProperties}>{lettera}</span>)}
              </span>
            ))}
          </span>
        ))}
      </p>
    </div>
  )
}
