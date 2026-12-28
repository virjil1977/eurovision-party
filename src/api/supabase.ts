import { isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js'
import { dallaPiuRecente } from '../lib/edizioni'
import { codiceDi, ErroreApi } from '../lib/errori'
import { votoVuoto } from '../lib/punti'
import { leggiPagina } from '../lib/ufficiale'
import { segui } from './diretta'
import { traduci, unaAllaVolta, type Diagnosi } from './guasti'
import type { Api, Edizione, MiaEdizione, Partecipazione, Persona, Piatto, Risposte, Risultato, Segreti, Spazio } from './tipi'

export type Ruolo = 'ospite' | 'regia'

interface Risposta {
  data: unknown
  error: unknown
  status?: number
}

/** I file che una funzione ha tolto dal database, divisi per spazio. */
type DaCancellare = Record<Spazio, string[]>

const EDIZIONE =
  'id, anno, prova, stato, top5_aperta, piatti_aperta, top5_esclusa, piatti_esclusa, foto_aperte, ' +
  'punti_piatto, in_rivelazione, piatti_svelati, nome_gioco2, audio_effetti, audio_musica, audio_voce'

const perPiatto = (righe: { piatto: string; opzione: string }[]): Risposte =>
  Object.fromEntries(righe.map(({ piatto, opzione }) => [piatto, opzione]))

// Un collegamento a un file vale un'ora; si riusa per 50 minuti, così il browser non riscarica la foto.
const VALE = 60 * 60
const RIUSA = 50 * 60 * 1000

export function creaApi(sb: SupabaseClient, ruolo: Ruolo, cercaGuasto: Diagnosi): Api {
  const diagnosi = unaAllaVolta(cercaGuasto)
  /** Finisce quando l'ultima uscita ha tolto l'accesso dal telefono. */
  let uscita: Promise<void> = Promise.resolve()
  const collegamenti = new Map<string, { indirizzo: string; scade: number }>()

  async function dati<T>(richiesta: PromiseLike<Risposta>): Promise<T> {
    const { data, error, status } = await richiesta
    if (error) throw await traduci(error, status, diagnosi)
    return data as T
  }

  /** Vero se il telefono ha un accesso. Senza rete l'accesso scaduto non si rinnova: è un errore, non un no. */
  async function haAccesso(): Promise<boolean> {
    const { data, error } = await sb.auth.getSession()
    if (error && isAuthRetryableFetchError(error)) throw await traduci(error, undefined, diagnosi)
    return data.session !== null
  }

  /**
   * Se l'accesso è scaduto e non si rinnova, supabase-js manda la richiesta senza, e il database la nega prima
   * di eseguirla: non è un vero rifiuto. O manca la rete, e lo dice haAccesso(), o ripeterla è sicuro.
   */
  async function chiama<T = void>(funzione: string, parametri?: object): Promise<T> {
    let risposta: Risposta = await sb.rpc(funzione, parametri)
    const negata = risposta.status === 401 || (risposta.error as { code?: string } | null)?.code === '42501'
    if (negata && (await haAccesso())) risposta = await sb.rpc(funzione, parametri)
    return dati<T>(Promise.resolve(risposta))
  }

  // La funzione prima, i file poi: al contrario resterebbe una foto rotta nell'elenco. Se un file non si
  // cancella l'azione vale lo stesso: resta orfano nello spazio, accettato.
  async function chiamaECancella(funzione: string, parametri: object): Promise<void> {
    const file = await chiama<DaCancellare>(funzione, parametri)
    for (const [spazio, percorsi] of Object.entries(file)) {
      if (percorsi.length) await sb.storage.from(spazio).remove(percorsi).catch(() => null)
    }
  }

  async function carica(spazio: Spazio, percorso: string, immagine: Blob): Promise<void> {
    const { error } = await sb.storage.from(spazio).upload(percorso, immagine, {
      contentType: 'image/jpeg',
      cacheControl: '31536000',
    })
    // Già arrivato con un tentativo precedente: i nomi sono UUID, non può essere un'altra foto.
    if (error && (error as { statusCode?: string }).statusCode !== '409') {
      throw await traduci(error, undefined, diagnosi)
    }
  }

  // A foto chiuse è già lo spazio a rifiutare, prima di registra_foto(), e non dice perché.
  async function caricaInGalleria(edizione: string, percorso: string, immagine: Blob): Promise<void> {
    try {
      await carica('foto', percorso, immagine)
    } catch (errore) {
      if (codiceDi(errore) !== 'non_autorizzato') throw errore
      const serata = await dati<{ foto_aperte: boolean } | null>(
        sb.from('edizioni').select('foto_aperte').eq('id', edizione).maybeSingle(),
      )
      throw serata?.foto_aperte === false ? new ErroreApi('foto_chiuse') : errore
    }
  }

  async function mioId(): Promise<string> {
    const io = await api.mioProfilo()
    if (!io) throw new ErroreApi('non_autorizzato')
    return io.id
  }

  const api: Api = {
    async entra(codice, nickname, pin) {
      const parametri = { p_codice: codice, p_nickname: nickname, p_pin: pin ?? null }
      const accedi = () => dati(sb.auth.signInAnonymously())
      await uscita
      if (!(await haAccesso())) await accedi()
      let risposta: Risposta = await sb.rpc('entra', parametri)
      // Chiave esterna mancante: l'accesso di questo telefono è stato cancellato dal progetto.
      if ((risposta.error as { code?: string } | null)?.code === '23503') {
        await api.esci()
        await accedi()
        risposta = await sb.rpc('entra', parametri)
      }
      return dati(Promise.resolve(risposta))
    },
    esci() {
      collegamenti.clear()
      uscita = new Promise((fatto) => {
        // SIGNED_OUT arriva appena l'accesso è tolto dal telefono: la revoca sul server prosegue da sola e,
        // se non riesce, per chi esce non cambia nulla.
        const { data } = sb.auth.onAuthStateChange((evento) => {
          if (evento === 'SIGNED_OUT') fatto()
        })
        void sb.auth.signOut({ scope: 'local' }).catch(() => null).finally(() => {
          data.subscription.unsubscribe()
          fatto()
        })
      })
      return uscita
    },

    async mioProfilo() {
      // La regia legge le partecipazioni di tutti: nessuna è la sua.
      if (ruolo === 'regia' || !(await haAccesso())) return null
      // Un ospite legge solo le proprie partecipazioni: quindi la persona è lui.
      const mia = await dati<{ persone: Persona } | null>(
        sb.from('partecipazioni').select('persone(id, nome, foto)').limit(1).maybeSingle(),
      )
      return mia?.persone ?? null
    },
    async mieEdizioni() {
      let edizioni: MiaEdizione[]
      if (ruolo === 'regia') {
        const tutte = await dati<Edizione[]>(sb.from('edizioni').select(EDIZIONE))
        edizioni = tutte.map((e) => ({ ...e, partecipazione: null }))
      } else {
        const mie = await dati<(Partecipazione & { edizioni: Edizione })[]>(
          sb.from('partecipazioni').select(`presente, top5_chiuso, piatti_chiuso, fuori_piatti, edizioni(${EDIZIONE})`),
        )
        edizioni = mie.map(({ edizioni: e, ...partecipazione }) => ({ ...e, partecipazione }))
      }
      return edizioni.sort(dallaPiuRecente)
    },
    async edizioneInCorso() {
      return (await api.mieEdizioni()).find((e) => e.stato === 'in_corso') ?? null
    },
    canzoni: (edizione) =>
      dati(sb.from('canzoni').select('id, ordine, paese, artista, titolo').eq('edizione', edizione).order('ordine')),
    async mioVoto(edizione) {
      const scelte = await dati<{ posto: number; canzone: string }[]>(
        sb.from('voti_top5').select('posto, canzone').eq('edizione', edizione),
      )
      return votoVuoto().map((_, i) => scelte.find((s) => s.posto === i + 1)?.canzone ?? null)
    },
    async mieNote(edizione) {
      const note = await dati<{ canzone: string; testo: string }[]>(
        sb.from('note_canzoni').select('canzone, testo').eq('edizione', edizione),
      )
      return Object.fromEntries(note.map(({ canzone, testo }) => [canzone, testo]))
    },
    async piatti(edizione) {
      type Opzione = Piatto['opzioni'][number] & { ordine: number }
      const righe = await dati<(Omit<Piatto, 'opzioni'> & { piatti_opzioni: Opzione[] })[]>(
        sb.from('piatti')
          .select('id, ordine, nome, ingredienti, immagine, piatti_opzioni(id, testo, ordine)')
          .eq('edizione', edizione).order('ordine'),
      )
      return righe.map(({ piatti_opzioni, ...piatto }) => ({
        ...piatto,
        opzioni: piatti_opzioni.sort((a, b) => a.ordine - b.ordine).map(({ id, testo }) => ({ id, testo })),
      }))
    },
    // Che cosa se ne può leggere, e quando, lo decide il database.
    soluzioni: async (edizione) =>
      perPiatto(await dati(
        sb.from('piatti_segreti').select('piatto, opzione, piatti!inner(edizione)').eq('piatti.edizione', edizione),
      )),
    mieRisposte: async (edizione) =>
      perPiatto(await dati(sb.from('voti_piatti').select('piatto, opzione').eq('edizione', edizione))),
    foto: (edizione) =>
      dati(
        sb.from('foto').select('id, autore, percorso, miniatura, creata').eq('edizione', edizione)
          .order('creata', { ascending: false }),
      ),
    async risultati(edizione) {
      const righe = await dati<(Omit<Risultato, 'nome' | 'foto'> & { persone: Persona })[]>(
        sb.from('risultati')
          .select(
            'persona, presente, punti_top5, punti_gioco2, nome_gioco2, posto_top5, totale, posto, ' +
              'persone(nome, foto)',
          )
          .eq('edizione', edizione),
      )
      return righe.map(({ persone, ...riga }) => ({ ...riga, ...persone }))
    },
    risultatoUfficiale: (edizione) => chiama('risultato_ufficiale', { p_edizione: edizione }),
    classificaGenerale: () => chiama('classifica_generale'),
    showVista: (edizione) => chiama('show_vista', { p_edizione: edizione }),
    segui: (edizione, quando) => segui(sb, edizione, ruolo === 'regia', quando),
    async collegamentoFoto(spazio, percorso) {
      const chiave = `${spazio}/${percorso}`
      const pronto = collegamenti.get(chiave)
      if (pronto && pronto.scade > Date.now()) return pronto.indirizzo
      const { signedUrl } = await dati<{ signedUrl: string }>(sb.storage.from(spazio).createSignedUrl(percorso, VALE))
      collegamenti.set(chiave, { indirizzo: signedUrl, scade: Date.now() + RIUSA })
      return signedUrl
    },

    votaTop5: (edizione, posto, canzone) =>
      chiama('vota_top5', { p_edizione: edizione, p_posto: posto, p_canzone: canzone }),
    chiudiVoto: (edizione, gioco) => chiama('chiudi_voto', { p_edizione: edizione, p_gioco: gioco }),
    votaPiatto: (piatto, opzione) => chiama('vota_piatto', { p_piatto: piatto, p_opzione: opzione }),
    annotaCanzone: (canzone, testo) => chiama('annota_canzone', { p_canzone: canzone, p_testo: testo }),
    async caricaFoto(edizione, file, immagine, miniatura) {
      const percorso = `${edizione}/${await mioId()}/${file}`
      await caricaInGalleria(edizione, `${percorso}.jpg`, immagine)
      await caricaInGalleria(edizione, `${percorso}_m.jpg`, miniatura)
      return api.registraFoto(edizione, `${percorso}.jpg`, `${percorso}_m.jpg`)
    },
    registraFoto: (edizione, percorso, miniatura) =>
      chiama('registra_foto', { p_edizione: edizione, p_percorso: percorso, p_miniatura: miniatura }),
    async caricaProfilo(immagine) {
      const percorso = `${await mioId()}/${crypto.randomUUID()}.jpg`
      await carica('profili', percorso, immagine)
      await api.impostaFotoProfilo(percorso)
      return percorso
    },
    impostaFotoProfilo: (percorso) => chiamaECancella('imposta_foto_profilo', { p_percorso: percorso }),
    impostaNickname: (nickname) => chiama('imposta_nickname', { p_nickname: nickname }),
    eliminaFoto: (foto) => chiamaECancella('elimina_foto', { p_foto: foto }),

    async accediRegia(email, password) {
      await uscita
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error?.code === 'invalid_credentials') throw new ErroreApi('accesso_errato')
      if (error?.code === 'email_not_confirmed') throw new ErroreApi('non_regia')
      if (error) throw await traduci(error, error.status, diagnosi)
      if (await api.accessoRegia()) return
      await api.esci()
      throw new ErroreApi('non_regia')
    },
    async accessoRegia() {
      if (!(await haAccesso())) return false
      try {
        // La funzione più leggera fra quelle che il database concede solo alla regia.
        await chiama('spazio_usato')
        return true
      } catch (errore) {
        if (codiceDi(errore) === 'non_autorizzato') return false
        throw errore
      }
    },
    async segreti(edizione) {
      const segreti = await dati<Segreti | null>(
        sb.from('edizioni_segreti').select('codice, codice_casa, risultato, risultato_auto, risultato_letto').eq('edizione', edizione).maybeSingle(),
      )
      if (!segreti) throw new ErroreApi('non_autorizzato')
      return segreti
    },
    creaEdizione: (anno, prova) => chiama('crea_edizione', { p_anno: anno, p_prova: prova }),
    impostaStato: (edizione, stato) => chiama('imposta_stato', { p_edizione: edizione, p_stato: stato }),
    rigeneraCodice: (edizione) => chiama('rigenera_codice', { p_edizione: edizione }),
    azzeraPin: (persona) => chiama('azzera_pin', { p_persona: persona }),
    rinominaPersona: (persona, nickname) => chiama('rinomina_persona', { p_persona: persona, p_nickname: nickname }),
    rimuoviPartecipante: (edizione, persona) =>
      chiamaECancella('rimuovi_partecipante', { p_edizione: edizione, p_persona: persona }),
    eliminaPersona: (persona) => chiamaECancella('elimina_persona', { p_persona: persona }),
    eliminaProva: (edizione) => chiamaECancella('elimina_prova', { p_edizione: edizione }),
    impostaVotazione: (edizione, gioco, aperta) =>
      chiama('imposta_votazione', { p_edizione: edizione, p_gioco: gioco, p_aperta: aperta }),
    riapriVoto: (edizione, persona, gioco) =>
      chiama('riapri_voto', { p_edizione: edizione, p_persona: persona, p_gioco: gioco }),
    escludiGioco: (edizione, gioco, escluso) =>
      chiama('escludi_gioco', { p_edizione: edizione, p_gioco: gioco, p_escluso: escluso }),
    impostaFuoriPiatti: (edizione, persona, fuori) =>
      chiama('imposta_fuori_piatti', { p_edizione: edizione, p_persona: persona, p_fuori: fuori }),
    impostaCanzoni: (edizione, righe) => chiama('imposta_canzoni', { p_edizione: edizione, p_righe: righe }),
    impostaRisultato: (edizione, canzoni) =>
      chiama('imposta_risultato', { p_edizione: edizione, p_canzoni: canzoni }),
    paginaFinale: leggiPagina,
    risultatoAutomatico: (edizione, canzoni) =>
      chiama('risultato_automatico', { p_edizione: edizione, p_canzoni: canzoni }),
    impostaRisultatoAuto: (edizione, acceso) =>
      chiama('imposta_risultato_auto', { p_edizione: edizione, p_auto: acceso }),
    salvaPiatto: (edizione, piatto) => chiama('salva_piatto', { p_edizione: edizione, p_piatto: piatto }),
    eliminaPiatto: (piatto) => chiamaECancella('elimina_piatto', { p_piatto: piatto }),
    ordinaPiatti: (edizione, piatti) => chiama('ordina_piatti', { p_edizione: edizione, p_piatti: piatti }),
    // Un nome nuovo ogni volta: con lo stesso, i telefoni mostrerebbero ancora la foto di prima.
    async caricaFotoPiatto(edizione, piatto, immagine) {
      const percorso = `${edizione}/${crypto.randomUUID()}.jpg`
      await carica('piatti', percorso, immagine)
      await chiamaECancella('imposta_foto_piatto', { p_piatto: piatto, p_percorso: percorso })
      return percorso
    },
    togliFotoPiatto: (piatto) => chiamaECancella('imposta_foto_piatto', { p_piatto: piatto, p_percorso: null }),
    impostaNomeGioco: (edizione, nome) => chiama('imposta_nome_gioco', { p_edizione: edizione, p_nome: nome }),
    impostaPuntiPiatto: (edizione, punti) => chiama('imposta_punti_piatto', { p_edizione: edizione, p_punti: punti }),
    statoSerata: (edizione) => chiama('stato_serata', { p_edizione: edizione }),
    showAzione: (edizione, versione, azione, persona) =>
      chiama('show_azione', {
        p_edizione: edizione, p_versione: versione, p_azione: azione, p_persona: persona ?? null,
      }),
    salvaEdizione: (edizione) => chiama('salva_edizione', { p_edizione: edizione }),
    impostaAudio: (edizione, { effetti, musica }) =>
      chiama('imposta_audio', { p_edizione: edizione, p_effetti: effetti, p_musica: musica }),
    // La colonna della lingua è rimasta nel database, ma il presentatore parla solo inglese.
    impostaVoce: (edizione, { voce }) =>
      chiama('imposta_voce', { p_edizione: edizione, p_voce: voce, p_lingua: 'en' }),
    chiudiFoto: (edizione, chiuse) => chiama('chiudi_foto', { p_edizione: edizione, p_chiuse: chiuse }),
    spazioUsato: () => chiama('spazio_usato'),
    copiaSerata: (edizione) => chiama('copia_serata', { p_edizione: edizione }),
  }
  return api
}
