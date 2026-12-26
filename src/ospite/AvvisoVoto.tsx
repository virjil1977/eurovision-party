import { messaggio } from '../lib/errori'
import type { ArchivioVoto, StatoVoto } from './voto'

const PERCHE_RIFIUTATA: Record<string, string> = {
  votazione_chiusa: 'la regia aveva già chiuso la votazione.',
  voto_gia_chiuso: 'avevi già chiuso la tua votazione.',
  non_autorizzato: "quella canzone non è più in elenco. Scegline un'altra.",
}
const PERCHE_IN_ATTESA: Record<string, string> = {
  rete: ': manca il collegamento',
  archivio_in_pausa: ": l'archivio sta dormendo, avvisa la regia",
}

interface Proprieta {
  voto: StatoVoto
  archivio: ArchivioVoto
}

/** Dice, in qualunque schermata, se una scelta aspetta ancora di essere salvata o è stata rifiutata. */
export function AvvisoVoto({ voto, archivio }: Proprieta) {
  return (
    <>
      <SceltaRifiutata voto={voto} archivio={archivio} />
      <SceltaInAttesa voto={voto} />
    </>
  )
}

export function SceltaRifiutata({ voto: { rifiuto }, archivio }: Proprieta) {
  if (!rifiuto) return null
  return (
    <div className="rifiuto">
      <p className="errore" role="alert">
        L'ultima scelta non è stata salvata: {PERCHE_RIFIUTATA[rifiuto] ?? `${messaggio(rifiuto)}.`}
      </p>
      <button type="button" className="bottone testo" onClick={archivio.capito}>Ho capito</button>
    </div>
  )
}

export function SceltaInAttesa({ voto: { posti, errore } }: Pick<Proprieta, 'voto'>) {
  if (!posti.includes('non_salvato')) return null
  return (
    <p className="errore" role="alert">
      Il tuo ultimo voto non è ancora salvato{PERCHE_IN_ATTESA[errore ?? '']}. Riprovo da solo, tieni aperta questa
      pagina.
    </p>
  )
}
