import { useState, type ChangeEvent } from 'react'
import type { Api } from '../api/tipi'
import { codiceDi, messaggio } from '../lib/errori'
import { riduci } from '../lib/foto'

const LATO = 480

/** Aggiunge, cambia o toglie la propria foto; `cambiata` rilegge il profilo. */
export function FotoProfilo({ api, haFoto, cambiata }: { api: Api; haFoto: boolean; cambiata: () => Promise<void> }) {
  const [attesa, setAttesa] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)

  async function esegui(azione: () => Promise<unknown>) {
    setAttesa(true)
    setErrore(null)
    try {
      await azione()
      await cambiata()
    } catch (e) {
      setErrore(codiceDi(e))
    } finally {
      setAttesa(false)
    }
  }

  function scelta(evento: ChangeEvent<HTMLInputElement>) {
    const file = evento.target.files?.[0]
    if (file) void esegui(async () => api.caricaProfilo(await riduci(file, LATO, true)))
    // Così si può scegliere di nuovo lo stesso file dopo un errore.
    evento.target.value = ''
  }

  return (
    <div className="azioni">
      <label className="bottone bianco" aria-disabled={attesa}>
        <span>{attesa ? 'Un momento…' : haFoto ? 'Cambia foto' : 'Aggiungi la tua foto'}</span>
        <input type="file" accept="image/*" disabled={attesa} onChange={scelta} />
      </label>
      {haFoto && (
        <button
          type="button" className="bottone testo" disabled={attesa}
          onClick={() => void esegui(() => api.impostaFotoProfilo(null))}
        >
          Togli la foto
        </button>
      )}
      {errore && <span className="errore" role="alert">{messaggio(errore)}</span>}
    </div>
  )
}
