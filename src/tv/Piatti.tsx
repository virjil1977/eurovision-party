import { useMemo } from 'react'
import type { Api, VistaShow } from '../api/tipi'
import { FotoPiatto } from '../ui/FotoPiatto'
import { Ritratto } from '../ui/Ritratto'
import { Anello } from './Anello'
import { Cartello } from './Cartello'
import { Classifica, IN_COLONNA } from './Classifica'
import { vittoria } from './commento'
import { larghezza } from './larghezza'

type VistaPiatti = NonNullable<VistaShow['piatti']>

/** Il gioco dei piatti: ogni piatto con i suoi cinque possibili ingredienti e, quando la regia lo svela, quello giusto. */
export function Piatti({ api, piatti }: { api: Api; piatti: VistaPiatti }) {
  const { numero, totale, nome, immagine, opzioni, misterioso, classifica } = piatti
  // La vista si rilegge di continuo: con lo stesso oggetto la foto non si richiede ogni volta.
  const foto = useMemo(() => ({ nome, immagine }), [nome, immagine])
  if (!numero) return <Cartello titolo="Indovina l'ingrediente">Arriva il primo piatto.</Cartello>
  return (
    <div className={classifica.length > IN_COLONNA ? 'scena con-piatto larga' : 'scena con-piatto'}>
      <h1>Che cosa manca?</h1>
      <section key={numero} className="in-tavola" aria-label="Il piatto" style={larghezza(nome)}>
        <p>Piatto {numero} di {totale}</p>
        <h2>{nome}</h2>
        <FotoPiatto api={api} piatto={foto} />
        <ul className={misterioso === null ? 'ingredienti' : 'ingredienti svelate'} aria-label="Possibili ingredienti">
          {opzioni.map((testo) => (
            <li key={testo} className={testo === misterioso ? 'giusta' : undefined}>
              {testo === misterioso && <span aria-hidden="true">✓</span>}
              <span style={larghezza(testo)}>{testo}</span>
              {testo === misterioso && <span className="solo-voce"> (quello giusto)</span>}
            </li>
          ))}
        </ul>
        <div className="indovini" aria-live="polite">{misterioso !== null && <Indovini api={api} persone={piatti.indovinato} />}</div>
      </section>
      <Classifica api={api} righe={classifica} ferma />
    </div>
  )
}

function Indovini({ api, persone }: { api: Api; persone: VistaPiatti['indovinato'] }) {
  if (!persone.length) return <p>Nessuno l'ha indovinato!</p>
  return (
    <>
      <p>L'hanno indovinato:</p>
      <ul className={persone.length > 6 ? 'folti' : undefined} aria-label="Chi l'ha indovinato">
        {persone.map((p) => (
          <li key={p.id}>
            <Anello presente={p.presente}><Ritratto api={api} persona={p} lato={36} /></Anello>
            <span>{p.nome}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Dopo l'ultimo piatto, la classifica del gioco a tutto schermo. */
export function ClassificaPiatti({ api, classifica }: { api: Api; classifica: VistaPiatti['classifica'] }) {
  if (!classifica.length) return <Cartello titolo="Eurovision Party">Lo show continua fra poco.</Cartello>
  return (
    <div className="scena riepilogo">
      <h1>La classifica dei piatti</h1>
      <p>{vittoria(classifica)}</p>
      <Classifica api={api} righe={classifica} />
    </div>
  )
}
