import { messaggio } from '../lib/errori'
import type { StatoVoto } from './voto'

const PERCHE: Record<string, string> = {
  votazione_chiusa: 'la regia aveva già chiuso la votazione.',
  voto_gia_chiuso: 'avevi già chiuso la tua votazione.',
}

/** Dice, in qualunque schermata, se una scelta aspetta ancora di essere salvata o è stata rifiutata. */
export function AvvisoVoto({ voto: { rifiuto, posti } }: { voto: StatoVoto }) {
  if (rifiuto) {
    return (
      <p className="errore" role="alert">
        L'ultima scelta non è stata salvata: {PERCHE[rifiuto] ?? `${messaggio(rifiuto)}.`}
      </p>
    )
  }
  if (!posti.includes('non_salvato')) return null
  return (
    <p className="errore" role="alert">
      Il tuo ultimo voto non è ancora salvato. Riprovo da solo, tieni aperta questa pagina.
    </p>
  )
}
