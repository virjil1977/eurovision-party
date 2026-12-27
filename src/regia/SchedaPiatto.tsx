import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type Ref } from 'react'
import type { Api, MiaEdizione, Piatto } from '../api/tipi'
import { codiceDi } from '../lib/errori'
import { riduci } from '../lib/foto'
import { chiave, pulisci } from '../lib/ingredienti'
import { Campo } from '../ui/Campo'
import { FotoPiatto } from '../ui/FotoPiatto'
import { spiega } from './testi'
import { useAzione } from './useAzione'

const LATO = 1600
const QUANTI = 5

/** Ciò che si sta scrivendo di un piatto. */
export interface BozzaPiatto {
  nome: string
  /** Quelli visibili, uno per riga. */
  ingredienti: string
  possibili: string[]
  /** Quale dei possibili, da 0. */
  giusta: number | null
  allergeni: string
  /**
   * Solo per un piatto nuovo: i nomi con cui si è provato a salvarlo e quali piatti c'erano prima del primo
   * tentativo. Se si perde la risposta, così lo si riconosce, anche cambiandogli nome, e non si salva due volte.
   */
  inviato?: { nomi: string[]; prima: string[] }
}

export const bozzaVuota = (): BozzaPiatto =>
  ({ nome: '', ingredienti: '', possibili: Array<string>(QUANTI).fill(''), giusta: null, allergeni: '' })

export function bozzaDi({ nome, ingredienti, opzioni, allergeni }: Piatto, giusta?: string): BozzaPiatto {
  const quale = opzioni.findIndex((o) => o.id === giusta)
  return {
    nome, ingredienti: ingredienti.join('\n'), possibili: opzioni.map((o) => o.testo), giusta: quale < 0 ? null : quale, allergeni,
  }
}

/** Il piatto nuovo di questa bozza, se un tentativo di prima era arrivato. */
export const giaArrivato = ({ inviato }: BozzaPiatto, piatti: Piatto[]) =>
  inviato && piatti.find((p) => !inviato.prima.includes(p.id) && inviato.nomi.some((n) => chiave(n) === chiave(p.nome)))

const righe = (testo: string) => testo.split('\n').filter((r) => chiave(r)).map(pulisci)

/** Per campo, che cosa manca o non va: le stesse regole del database, dette prima di chiamarlo. */
function controlla({ nome, ingredienti, possibili, giusta, allergeni }: BozzaPiatto) {
  const visibili = righe(ingredienti).map(chiave)
  const chiavi = possibili.map(chiave)
  const errori = {
    nome: pulisci(nome) ? undefined : 'Scrivi il nome del piatto.',
    ingredienti: visibili.length ? undefined : 'Scrivi almeno un ingrediente.',
    possibili: chiavi.map((c, i) => {
      const uguale = chiavi.indexOf(c)
      return !c ? 'Scrivi un ingrediente.'
        : uguale < i ? `È uguale al possibile ingrediente ${uguale + 1}.`
        : visibili.includes(c) ? 'È già fra gli ingredienti visibili.'
        : undefined
    }),
    giusta: giusta === null ? 'Segna quello giusto.' : undefined,
    allergeni: pulisci(allergeni) ? undefined : 'Scrivi gli allergeni, oppure: nessuno.',
  }
  const { possibili: dei, ...altri } = errori
  return { errori, tuttoBene: ![...dei, ...Object.values(altri)].some(Boolean) }
}

/** Un piatto salvato la cui foto non è arrivata. */
export interface FotoPersa {
  piatto: string
  codice: string
}

interface Proprieta {
  api: Api
  edizione: MiaEdizione
  piatti: Piatto[]
  /** Manca se il piatto è nuovo. */
  piatto?: Piatto
  /** L'opzione giusta già salvata. */
  giusta?: string
  /** Il gioco è partito in TV. */
  partito: boolean
  bozza: BozzaPiatto
  scrivi: (bozza: BozzaPiatto) => void
  rileggi: () => Promise<void>
  titolo?: Ref<HTMLHeadingElement>
  /** Vuole chiudere; se il piatto è salvato ma la foto no, dice quale. */
  chiudi: (persa?: FotoPersa) => void
}

/** Il modulo di un piatto, nuovo o già salvato. */
export function SchedaPiatto(proprieta: Proprieta) {
  const { api, edizione, piatti, piatto, giusta, partito, scrivi, rileggi, titolo, chiudi } = proprieta
  // A gioco partito possibili e risposta non cambiano più: valgono quelli salvati, qualunque cosa si fosse scritta.
  const salvata = piatto && partito ? bozzaDi(piatto, giusta) : null
  const bozza = salvata ? { ...proprieta.bozza, possibili: salvata.possibili, giusta: salvata.giusta } : proprieta.bozza
  const id = useId()
  const modulo = useRef<HTMLFormElement>(null)
  const [tentativi, setTentativi] = useState(0)
  const { occupato, errore, fai } = useAzione(rileggi)
  const [fotoOccupata, setFotoOccupata] = useState(false)
  /** La foto scelta per un piatto non ancora salvato. */
  const [fotoNuova, setFotoNuova] = useState<Blob | null>(null)

  const { errori, tuttoBene } = controlla(bozza)
  const mostrati = tentativi ? errori : null
  const cambia = (nuovo: Partial<BozzaPiatto>) => scrivi({ ...bozza, ...nuovo })
  const arrivato = !piatto && !occupato && giaArrivato(bozza, piatti)
  const fermo = occupato || fotoOccupata

  // Il primo campo da sistemare può essere fuori dallo schermo.
  useEffect(() => {
    if (tentativi) modulo.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [tentativi])

  async function salva(evento: FormEvent) {
    evento.preventDefault()
    if (fermo) return
    if (!tuttoBene) return setTentativi(tentativi + 1)
    const testi = bozza.possibili.map(pulisci)
    let persa: FotoPersa | undefined
    if (!piatto) {
      const { nomi, prima } = bozza.inviato ?? { nomi: [], prima: piatti.map((p) => p.id) }
      cambia({ inviato: { nomi: [...nomi, bozza.nome], prima } })
    }
    const riuscito = await fai(async () => {
      let id = piatto?.id
      let ordine = piatto?.ordine
      if (!piatto) {
        const adesso = await api.piatti(edizione.id)
        const gia = giaArrivato(bozza, adesso)
        id = gia?.id
        ordine = gia?.ordine ?? adesso.length + 1
      }
      const salvato = await api.salvaPiatto(edizione.id, {
        id, ordine: ordine!, nome: pulisci(bozza.nome), ingredienti: righe(bozza.ingredienti), allergeni: pulisci(bozza.allergeni),
        misterioso: testi[bozza.giusta!]!, sbagliate: testi.filter((_, i) => i !== bozza.giusta),
      })
      if (!fotoNuova) return
      try {
        await api.caricaFotoPiatto(edizione.id, salvato, fotoNuova)
      } catch (e) {
        persa = { piatto: salvato, codice: codiceDi(e) }
      }
    })
    if (riuscito) chiudi(persa)
  }

  const nome = piatto?.nome ?? 'Nuovo piatto'
  return (
    <form ref={modulo} className="modulo-piatto" noValidate aria-label={nome} onSubmit={salva}>
      <h3 ref={titolo} tabIndex={-1}>{nome}</h3>
      <Campo
        etichetta="Nome del piatto" autoComplete="off" value={bozza.nome} disabled={occupato} errore={mostrati?.nome}
        cambia={(v) => cambia({ nome: v })}
      />
      <div className="campo">
        <label htmlFor={`${id}-visibili`}>Ingredienti visibili, uno per riga</label>
        <textarea
          id={`${id}-visibili`} rows={5} value={bozza.ingredienti} disabled={occupato} autoCapitalize="sentences"
          aria-invalid={mostrati?.ingredienti ? true : undefined}
          aria-describedby={mostrati?.ingredienti ? `${id}-visibili-errore` : undefined}
          onChange={(e) => cambia({ ingredienti: e.target.value })}
        />
        {mostrati?.ingredienti && <span id={`${id}-visibili-errore`} className="errore" role="alert">{mostrati.ingredienti}</span>}
      </div>
      <fieldset>
        <legend>I cinque possibili ingredienti</legend>
        <p className="nota">
          {salvata
            ? 'Il gioco è partito in TV: questi non cambiano più.'
            : 'Uno solo è nel piatto: è quello da indovinare. Gli ospiti li vedono mescolati.'}
        </p>
        {bozza.possibili.map((testo, i) => (
          <div key={i} className="possibile">
            <Campo
              etichetta={`Possibile ingrediente ${i + 1}`} autoComplete="off" value={testo} disabled={occupato || !!salvata}
              errore={mostrati?.possibili[i]}
              cambia={(v) => cambia({ possibili: bozza.possibili.map((t, n) => (n === i ? v : t)) })}
            />
            <label className="opzione">
              <input
                type="radio" name={`${id}-giusta`} checked={bozza.giusta === i} disabled={occupato || !!salvata}
                aria-invalid={mostrati?.giusta ? true : undefined} onChange={() => cambia({ giusta: i })}
              />
              <span>È quello giusto<span className="solo-voce">: possibile ingrediente {i + 1}</span></span>
            </label>
          </div>
        ))}
        {mostrati?.giusta && <p className="errore" role="alert">{mostrati.giusta}</p>}
      </fieldset>
      <Campo
        etichetta="Allergeni" autoComplete="off" value={bozza.allergeni} disabled={occupato} errore={mostrati?.allergeni}
        cambia={(v) => cambia({ allergeni: v })}
      />
      <p className="nota">Anche quelli dell'ingrediente misterioso. Se non ce ne sono scrivi: nessuno.</p>
      <Foto
        {...{ api, edizione, piatto, rileggi, fotoNuova, setFotoNuova }} disabled={occupato} occupata={setFotoOccupata}
      />
      {arrivato ? (
        <p role="status">È già in elenco: si era persa solo la risposta. Premi di nuovo «Salva il piatto» per finire.</p>
      ) : errore && (
        <p className="errore" role="alert">
          {spiega(errore)}.
          {errore === 'piatti_gia_votati' && ' Per cambiarli premi «Lascia com\'era», poi «Elimina», e aggiungi il piatto da capo.'}
        </p>
      )}
      <button type="submit" className="bottone largo" disabled={fermo}>{occupato ? 'Salvo…' : 'Salva il piatto'}</button>
      <button type="button" className="bottone testo" disabled={fermo} onClick={() => chiudi()}>Lascia com'era</button>
    </form>
  )
}

interface ProprietaFoto extends Pick<Proprieta, 'api' | 'edizione' | 'piatto' | 'rileggi'> {
  fotoNuova: Blob | null
  setFotoNuova: (foto: Blob | null) => void
  disabled: boolean
  occupata: (occupata: boolean) => void
}

/** Di un piatto salvato la foto cambia subito; quella di uno nuovo aspetta il primo salvataggio. */
function Foto({ api, edizione, piatto, rileggi, fotoNuova, setFotoNuova, disabled, occupata }: ProprietaFoto) {
  const { occupato, errore, fai } = useAzione(rileggi)
  const immagine = piatto?.immagine ?? null
  /** Quella che c'era quando si è provato a cambiarla: se poi è diversa si era persa solo la risposta. */
  const [era, setEra] = useState<string | null>(null)
  const haFoto = piatto ? immagine !== null : fotoNuova !== null

  async function esegui(azione: () => Promise<unknown>) {
    setEra(immagine)
    occupata(true)
    await fai(azione)
    occupata(false)
  }

  function scelta(evento: ChangeEvent<HTMLInputElement>) {
    const file = evento.target.files?.[0]
    if (file) {
      void esegui(async () => {
        const ridotta = await riduci(file, LATO, false)
        if (piatto) await api.caricaFotoPiatto(edizione.id, piatto.id, ridotta)
        else setFotoNuova(ridotta)
      })
    }
    // Così si può scegliere di nuovo lo stesso file dopo un errore.
    evento.target.value = ''
  }

  return (
    <div className="scelta-foto">
      {piatto && <FotoPiatto api={api} piatto={piatto} />}
      <div className="scelta">
        <label className="bottone bianco" aria-disabled={occupato || disabled}>
          <span>{occupato ? 'Un momento…' : haFoto ? 'Cambia foto' : 'Aggiungi una foto'}</span>
          <input type="file" accept="image/*" disabled={occupato || disabled} onChange={scelta} />
        </label>
        {haFoto && (
          <button
            type="button" className="bottone testo" disabled={occupato || disabled}
            onClick={() => (piatto ? void esegui(() => api.togliFotoPiatto(piatto.id)) : setFotoNuova(null))}
          >
            Togli la foto
          </button>
        )}
      </div>
      {!piatto && fotoNuova && <p className="nota" role="status">Foto scelta: si carica quando salvi il piatto.</p>}
      {errore && immagine === era && <p className="errore" role="alert">{spiega(errore)}.</p>}
    </div>
  )
}
