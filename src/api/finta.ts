import { dallaPiuRecente } from '../lib/edizioni'
import { ErroreApi } from '../lib/errori'
import { erroreNickname, pulisciNickname } from '../lib/nomi'
import { NOTA_MASSIMA, quantiCaratteri } from '../lib/nota'
import { POSTI, votoVuoto } from '../lib/punti'
import { conservaFile } from './fintaFile'
import { piattiLetti, soluzioniDi, trovaPiatto, type PiattoFinto } from './fintaPiatti'
import { iniziato, vistaOspiteFinta, type ShowFinto } from './fintaShow'
import type {
  Api, Canzone, Edizione, Foto, Gioco, MiaEdizione, Partecipazione, Persona, RigaGenerale, Risposte, Risultato, VistaShow, Voto,
} from './tipi'

// Un'Api in memoria per i test e per guardare le schermate senza database. Non ripete le regole del
// database: simula l'ingresso, le letture, i voti e lo show, il resto cambia solo lo stato. La regia sullo stesso stato è
// regiaFinta().

export interface StatoFinto {
  /** La persona collegata a questo telefono. */
  io: string | null
  codici: { edizione: string; codice: string; codice_casa: string }[]
  persone: (Persona & { pin: string | null; bloccata?: boolean })[]
  edizioni: Edizione[]
  partecipazioni: (Partecipazione & { edizione: string; persona: string })[]
  canzoni: Record<string, Canzone[]>
  /** I voti di chi è collegato, per edizione. */
  voti: Record<string, Voto>
  /** I voti degli altri: per edizione, poi per persona. Ne escono solo i conteggi per la regia. */
  votiAltrui: Record<string, Record<string, Voto>>
  piatti: Record<string, PiattoFinto[]>
  /** Le risposte ai piatti, di tutti: per edizione, poi per persona. */
  risposte: Record<string, Record<string, Risposte>>
  /** Le note sulle canzoni: per persona, poi per canzone. */
  note: Record<string, Record<string, string>>
  foto: Record<string, Foto[]>
  risultati: Record<string, Risultato[]>
  /** Il risultato della finale inserito dalla regia. */
  ufficiali: Record<string, string[]>
  /** Dove l'automatico è acceso, e quando ha letto il risultato. */
  autoAcceso: Record<string, boolean>
  letti: Record<string, string>
  /** La pagina con la classifica ufficiale; null per leggere quella vera. */
  pagina: string | null
  generale: RigaGenerale[]
  /** I passi dello show, per edizione. */
  show: Record<string, ShowFinto>
  /** Una vista decisa a mano, al posto di quella che si ricava dai passi. */
  viste: Record<string, VistaShow>
  /** Indirizzo di ogni file, per percorso. */
  file: Record<string, string>
  /** Vero se la regia è entrata su questo dispositivo. */
  regiaDentro: boolean
  /** Byte occupati da tutte le foto. */
  spazio: number
}

export interface ApiFinta extends Api {
  /** Si può cambiare direttamente; poi avvisa() fa rileggere le schermate, come la diretta. */
  stato: StatoFinto
  avvisa(): void
  /** Quante schermate stanno seguendo. */
  seguaci(): number
}

export function edizioneFinta(campi: Partial<Edizione> = {}): Edizione {
  return {
    id: 'ed-2027',
    anno: 2027,
    prova: false,
    stato: 'in_corso',
    top5_aperta: false,
    piatti_aperta: false,
    top5_esclusa: false,
    piatti_esclusa: true,
    foto_aperte: true,
    punti_piatto: 1,
    in_rivelazione: null,
    piatti_svelati: false,
    nome_gioco2: 'Gioco della serata',
    audio_effetti: true,
    audio_musica: true,
    audio_voce: true,
    ...campi,
  }
}

type PersonaFinta = StatoFinto['persone'][number]

const stesso = (a: string, b: string) => pulisciNickname(a).toLowerCase() === pulisciNickname(b).toLowerCase()

/** Ripulito, se si può dare a `chi`; altrimenti rifiuta come il database. */
export function nicknameFinto(persone: PersonaFinta[], scritto: string, chi?: PersonaFinta): string {
  if (erroreNickname(scritto)) throw new ErroreApi('dati_non_validi')
  const nome = pulisciNickname(scritto)
  if (persone.some((p) => p !== chi && stesso(p.nome, nome))) throw new ErroreApi('nickname_occupato')
  return nome
}

export function apiFinta(iniziale: Partial<StatoFinto> = {}): ApiFinta {
  const stato: StatoFinto = {
    io: null,
    codici: [{ edizione: 'ed-2027', codice: 'FESTA234', codice_casa: 'CASA2345' }],
    persone: [],
    edizioni: [edizioneFinta()],
    partecipazioni: [],
    canzoni: {},
    voti: {},
    votiAltrui: {},
    piatti: {},
    risposte: {},
    note: {},
    foto: {},
    risultati: {},
    ufficiali: {},
    autoAcceso: {},
    letti: {},
    pagina: null,
    generale: [],
    show: {},
    viste: {},
    file: {},
    regiaDentro: false,
    spazio: 0,
    ...iniziale,
  }
  const seguaci = new Set<() => void>()
  let contatore = 0
  const nuovoId = (tipo: string) => `${tipo}-${++contatore}`
  const avvisa = () => seguaci.forEach((quando) => quando())
  const io = () => {
    const persona = stato.persone.find((p) => p.id === stato.io)
    if (!persona) throw new ErroreApi('non_autorizzato')
    return persona
  }
  const edizione = (id: string) => {
    const trovata = stato.edizioni.find((e) => e.id === id)
    if (!trovata) throw new ErroreApi('dati_non_validi')
    return trovata
  }
  const mie = (): MiaEdizione[] =>
    stato.edizioni
      .flatMap((e) => {
        const mia = stato.partecipazioni.find((p) => p.edizione === e.id && p.persona === stato.io)
        if (!mia) return []
        const { presente, top5_chiuso, piatti_chiuso, fuori_piatti = false } = mia
        return [{ ...e, partecipazione: { presente, top5_chiuso, piatti_chiuso, fuori_piatti } }]
      })
      .sort(dallaPiuRecente)
  /** I controlli di private.esigi_voto_aperto, nello stesso ordine. */
  const esigiVotoAperto = (id: string, gioco: Gioco) => {
    const mia = stato.partecipazioni.find((p) => p.edizione === id && p.persona === stato.io)
    if (!mia) throw new ErroreApi('non_autorizzato')
    if (gioco === 'piatti' && !mia.presente) throw new ErroreApi('solo_alla_festa')
    if (gioco === 'piatti' && mia.fuori_piatti) throw new ErroreApi('fuori_dal_gioco')
    const e = edizione(id)
    if (e.stato !== 'in_corso' || !(gioco === 'top5' ? e.top5_aperta : e.piatti_aperta)) throw new ErroreApi('votazione_chiusa')
    if (gioco === 'top5' ? mia.top5_chiuso : mia.piatti_chiuso) throw new ErroreApi('voto_gia_chiuso')
    return mia
  }
  const conserva = (percorso: string, file: Blob) => conservaFile(stato, percorso, file)
  /** Come si chiama adesso chi compare in una riga, anche se la riga è di prima. */
  const conNomi = <R extends { persona: string }>(righe: R[] = []): R[] => righe.map((riga) => {
    const p = stato.persone.find(({ id }) => id === riga.persona)
    return p ? { ...riga, nome: p.nome } : riga
  })
  const nonSimulato = (nome: string) => async (): Promise<never> => {
    throw new Error(`apiFinta non simula ancora ${nome}`)
  }

  return {
    stato,
    avvisa,
    seguaci: () => seguaci.size,

    async entra(codice, nickname, pin) {
      const no = (esito: Exclude<Awaited<ReturnType<Api['entra']>>['esito'], 'ok'>) =>
        ({ esito, persona: null, edizione: null }) as const
      const scritto = codice.trim().toUpperCase()
      const invito = stato.codici.find((c) => c.codice === scritto || c.codice_casa === scritto)
      if (!invito) return no('codice_errato')
      if (erroreNickname(nickname)) return no('dati_non_validi')
      const { stato: fase } = edizione(invito.edizione)
      let persona = stato.persone.find((p) => stesso(p.nome, nickname))
      const partecipa = stato.partecipazioni.find((p) => p.edizione === invito.edizione && p.persona === persona?.id)
      if (fase === 'preparazione' || (fase === 'conclusa' && !partecipa)) return no('serata_chiusa')
      if (persona?.bloccata) return no('bloccato')
      if (!pin) return no(persona?.pin ? 'pin_richiesto' : 'pin_da_creare')
      if (persona?.pin && persona.pin !== pin) return no('pin_errato')
      if (!persona) {
        persona = { id: nuovoId('persona'), nome: pulisciNickname(nickname), foto: null, pin }
        stato.persone.push(persona)
      }
      persona.pin = pin
      const presente = invito.codice === scritto
      if (!partecipa) {
        stato.partecipazioni.push({
          edizione: invito.edizione, persona: persona.id, presente, top5_chiuso: false, piatti_chiuso: false,
        })
      } else if (presente && fase === 'in_corso' && !iniziato(stato, invito.edizione, 'avvia_piatti')) partecipa.presente = true
      stato.io = persona.id
      return { esito: 'ok', persona: persona.id, edizione: invito.edizione }
    },
    async esci() {
      stato.io = null
    },

    async mioProfilo() {
      const persona = stato.persone.find((p) => p.id === stato.io)
      if (!persona || !mie().length) return null
      const { id, nome, foto } = persona
      return { id, nome, foto }
    },
    mieEdizioni: async () => mie(),
    edizioneInCorso: async () => mie().find((e) => e.stato === 'in_corso') ?? null,
    canzoni: async (ed) => stato.canzoni[ed] ?? [],
    mioVoto: async (ed) => [...(stato.voti[ed] ?? votoVuoto())],
    async mieNote(ed) {
      const mie = (stato.io && stato.note[stato.io]) || {}
      return Object.fromEntries((stato.canzoni[ed] ?? []).flatMap(({ id }) => (mie[id] ? [[id, mie[id]]] : [])))
    },
    piatti: async (ed) => piattiLetti(stato, ed),
    soluzioni: async (ed) => (edizione(ed).piatti_svelati ? soluzioniDi(stato, ed) : {}),
    mieRisposte: async (ed) => ({ ...(stato.io ? stato.risposte[ed]?.[stato.io] : {}) }),
    foto: async (ed) => stato.foto[ed] ?? [],
    risultati: async (ed) => conNomi(stato.risultati[ed]),
    async risultatoUfficiale(ed) {
      if (edizione(ed).stato !== 'conclusa') throw new ErroreApi('non_autorizzato')
      return stato.ufficiali[ed] ?? null
    },
    classificaGenerale: async () => conNomi(stato.generale),
    async showVista(ed) {
      if (!stato.partecipazioni.some((p) => p.edizione === ed && p.persona === stato.io)) throw new ErroreApi('non_autorizzato')
      return stato.viste[ed] ?? vistaOspiteFinta(stato, ed)
    },
    segui(_edizione, quando) {
      seguaci.add(quando)
      return () => void seguaci.delete(quando)
    },
    async collegamentoFoto(_spazio, percorso) {
      const indirizzo = stato.file[percorso]
      if (!indirizzo) throw new ErroreApi('sconosciuto')
      return indirizzo
    },

    async votaTop5(ed, posto, canzone) {
      esigiVotoAperto(ed, 'top5')
      if (posto < 1 || posto > POSTI) throw new ErroreApi('dati_non_validi')
      if (canzone && !stato.canzoni[ed]?.some((c) => c.id === canzone)) throw new ErroreApi('non_autorizzato')
      const voto = [...(stato.voti[ed] ?? votoVuoto())]
      if (canzone && voto.some((c, i) => c === canzone && i !== posto - 1)) throw new ErroreApi('canzone_gia_scelta')
      voto[posto - 1] = canzone
      // Senza avvisa(): anche nel database i voti non passano dalla diretta.
      stato.voti[ed] = voto
    },
    async chiudiVoto(ed, gioco) {
      const mia = esigiVotoAperto(ed, gioco)
      if (gioco === 'top5' && (stato.voti[ed] ?? []).filter(Boolean).length !== POSTI) throw new ErroreApi('voto_incompleto')
      if (gioco === 'top5') mia.top5_chiuso = true
      else mia.piatti_chiuso = true
      avvisa()
    },
    async votaPiatto(id, opzione) {
      const [ed, piatto] = trovaPiatto(stato, id) ?? []
      if (!ed || !piatto) throw new ErroreApi('non_autorizzato')
      const { persona } = esigiVotoAperto(ed, 'piatti')
      if (opzione && !piatto.opzioni.some((o) => o.id === opzione)) throw new ErroreApi('non_autorizzato')
      // Senza avvisa(), come per la top 7.
      const mie = ((stato.risposte[ed] ??= {})[persona] ??= {})
      if (opzione) mie[id] = opzione
      else delete mie[id]
    },
    async annotaCanzone(canzone, testo) {
      if (!mie().some((e) => stato.canzoni[e.id]?.some((c) => c.id === canzone))) throw new ErroreApi('non_autorizzato')
      const pulito = testo.trim()
      if (quantiCaratteri(pulito) > NOTA_MASSIMA) throw new ErroreApi('dati_non_validi')
      const note = (stato.note[stato.io!] ??= {})
      if (pulito) note[canzone] = pulito
      else delete note[canzone]
    },
    async caricaFoto(ed, file, immagine, miniatura) {
      const percorso = `${ed}/${io().id}/${file}`
      if (!edizione(ed).foto_aperte) throw new ErroreApi('foto_chiuse')
      conserva(`${percorso}.jpg`, immagine)
      conserva(`${percorso}_m.jpg`, miniatura)
      return this.registraFoto(ed, `${percorso}.jpg`, `${percorso}_m.jpg`)
    },
    async registraFoto(ed, percorso, miniatura) {
      if (!edizione(ed).foto_aperte) throw new ErroreApi('foto_chiuse')
      const gia = (stato.foto[ed] ??= []).find((f) => f.percorso === percorso)
      if (gia) return gia.id
      const id = nuovoId('foto')
      stato.foto[ed] = [{ id, autore: io().id, percorso, miniatura, creata: new Date().toISOString() }, ...stato.foto[ed]!]
      avvisa()
      return id
    },
    async caricaProfilo(immagine) {
      const percorso = `${io().id}/${nuovoId('profilo')}.jpg`
      conserva(percorso, immagine)
      await this.impostaFotoProfilo(percorso)
      return percorso
    },
    async impostaFotoProfilo(percorso) {
      // Senza avvisa(), qui e nel nickname: la tabella delle persone non passa dalla diretta.
      io().foto = percorso
    },
    async impostaNickname(nickname) {
      io().nome = nicknameFinto(stato.persone, nickname, io())
    },
    async eliminaFoto(id) {
      for (const ed of Object.keys(stato.foto)) stato.foto[ed] = stato.foto[ed]!.filter((f) => f.id !== id)
      avvisa()
    },

    // La regia: ciò che serve lo simula regiaFinta(); il resto arriva con i task che lo usano.
    accediRegia: nonSimulato('accediRegia'),
    accessoRegia: async () => false,
    segreti: nonSimulato('segreti'),
    creaEdizione: nonSimulato('creaEdizione'),
    impostaStato: nonSimulato('impostaStato'),
    rigeneraCodice: nonSimulato('rigeneraCodice'),
    azzeraPin: nonSimulato('azzeraPin'),
    rinominaPersona: nonSimulato('rinominaPersona'),
    rimuoviPartecipante: nonSimulato('rimuoviPartecipante'),
    eliminaPersona: nonSimulato('eliminaPersona'),
    eliminaProva: nonSimulato('eliminaProva'),
    impostaVotazione: nonSimulato('impostaVotazione'),
    riapriVoto: nonSimulato('riapriVoto'),
    escludiGioco: nonSimulato('escludiGioco'),
    impostaFuoriPiatti: nonSimulato('impostaFuoriPiatti'),
    impostaCanzoni: nonSimulato('impostaCanzoni'),
    impostaRisultato: nonSimulato('impostaRisultato'),
    paginaFinale: nonSimulato('paginaFinale'),
    risultatoAutomatico: nonSimulato('risultatoAutomatico'),
    impostaRisultatoAuto: nonSimulato('impostaRisultatoAuto'),
    salvaPiatto: nonSimulato('salvaPiatto'),
    eliminaPiatto: nonSimulato('eliminaPiatto'),
    ordinaPiatti: nonSimulato('ordinaPiatti'),
    caricaFotoPiatto: nonSimulato('caricaFotoPiatto'),
    togliFotoPiatto: nonSimulato('togliFotoPiatto'),
    impostaPuntiPiatto: nonSimulato('impostaPuntiPiatto'),
    impostaNomeGioco: nonSimulato('impostaNomeGioco'),
    statoSerata: nonSimulato('statoSerata'),
    showAzione: nonSimulato('showAzione'),
    salvaEdizione: nonSimulato('salvaEdizione'),
    impostaAudio: nonSimulato('impostaAudio'),
    impostaVoce: nonSimulato('impostaVoce'),
    chiudiFoto: nonSimulato('chiudiFoto'),
    spazioUsato: nonSimulato('spazioUsato'),
    copiaSerata: nonSimulato('copiaSerata'),
  }
}
