// Il contratto fra le schermate e i dati. I nomi dei campi sono quelli restituiti dal database.

export type Gioco = 'top5' | 'piatti'
export type Spazio = 'foto' | 'profili' | 'piatti'

export interface Persona {
  id: string
  nome: string
  cognome: string
  /** Facoltativo e non unico: come si scrive accanto al nome lo dice lib/nomi.ts. */
  nickname: string | null
  /** Percorso nello spazio `profili`; si apre con collegamentoFoto(). */
  foto: string | null
}

export interface Edizione {
  id: string
  anno: number
  prova: boolean
  stato: 'preparazione' | 'in_corso' | 'conclusa'
  top5_aperta: boolean
  piatti_aperta: boolean
  top5_esclusa: boolean
  piatti_esclusa: boolean
  foto_aperte: boolean
  punti_piatto: number
  in_rivelazione: Gioco | 'finale' | null
  piatti_svelati: boolean
  nome_gioco2: string
  /** I suoni dello schermo TV. */
  audio_effetti: boolean
  audio_musica: boolean
}

export interface Partecipazione {
  presente: boolean
  top5_chiuso: boolean
  piatti_chiuso: boolean
}

export interface MiaEdizione extends Edizione {
  /** Sempre presente per un ospite; null per la regia, che vede tutte le edizioni. */
  partecipazione: Partecipazione | null
}

export type EsitoIngresso =
  | 'ok'
  | 'pin_da_creare'
  | 'pin_richiesto'
  | 'pin_errato'
  | 'bloccato'
  | 'codice_errato'
  | 'serata_chiusa'
  | 'dati_non_validi'

export type Ingresso =
  | { esito: 'ok'; persona: string; edizione: string }
  | { esito: Exclude<EsitoIngresso, 'ok'>; persona: null; edizione: null }

export interface Canzone {
  id: string
  ordine: number
  paese: string
  artista: string
  titolo: string
  /** Il codice del video su YouTube, non l'indirizzo. */
  video: string | null
}

/** Senza id è una canzone nuova; senza video non ne ha. */
export type RigaCanzone = Omit<Canzone, 'id' | 'video'> & { id?: string; video?: string | null }

/** Le canzoni dal 1° al 5° posto, sempre cinque valori; null dove manca la scelta. */
export type Voto = (string | null)[]

export interface StatoOspite {
  persona: string
  nome: string
  cognome: string
  nickname: string | null
  foto: string | null
  presente: boolean
  top5_scelti: number
  top5_chiuso: boolean
  piatti_scelti: number
  piatti_chiuso: boolean
}

/** Ciò che di un'edizione legge solo la regia. */
export interface Segreti {
  /** Del QR esposto in casa: fa entrare come presente. */
  codice: string
  /** Del link da inviare: fa entrare come da casa. */
  codice_casa: string
  /** Le canzoni dal 1° al 5° posto della finale; null finché non si inserisce. */
  risultato: string[] | null
}

export interface Risultato {
  persona: string
  nome: string
  cognome: string
  nickname: string | null
  foto: string | null
  presente: boolean
  punti_top5: number | null
  punti_gioco2: number | null
  nome_gioco2: string | null
  posto_top5: number | null
  totale: number | null
  posto: number | null
}

export interface Foto {
  id: string
  autore: string
  percorso: string
  miniatura: string
  creata: string
}

export interface RigaGenerale {
  persona: string
  nome: string
  cognome: string
  nickname: string | null
  punteggio: number
  variazione: number
  posto: number
  /** Solo gli anni a cui ha partecipato anche chi legge. */
  anni: { anno: number; posto_top5: number; punteggio: number }[]
}

export interface Mini extends Persona {
  presente: boolean
}
export type InClassifica = Mini & { posto: number; punti: number }

export type AzioneShow =
  | 'avvia_top5'
  | 'scegli'
  | 'mostra'
  | 'avvia_piatti'
  | 'piatto'
  | 'svela'
  | 'avvia_finale'
  | 'prossimo'
  | 'indietro'
  | 'ricomincia'

export interface VistaShow {
  versione: number
  fase: 'fermo' | Gioco | 'finale'
  /** Vuoto per chi partecipa. */
  azioni: AzioneShow[]
  top5Finito: boolean
  piattiFinito: boolean
  top5?: {
    corrente:
      | (Mini & { pronostici: { posto: number; paese: string; punti: number | null }[]; totale: number | null })
      | null
    classifica: InClassifica[]
    /** Vuoto per chi partecipa. */
    restanti: Mini[]
  }
  piatti?: {
    numero: number
    totale: number
    nome: string
    opzioni: string[]
    misterioso: string | null
    indovinato: Mini[]
    classifica: InClassifica[]
  }
  finale?: {
    svelati: (InClassifica & { puntiTop5: number | null; puntiGioco2: number | null })[]
    mancanti: number
    vincitori: Mini[]
  }
}

export interface CopiaSerata {
  edizione: { id: string; anno: number; prova: boolean; top5_esclusa: boolean; piatti_esclusa: boolean }
  risultato: { posto: number; paese: string; artista: string; titolo: string }[]
  persone: Omit<Risultato, 'foto'>[]
  voti_top5: { persona: string; posto: number; paese: string; artista: string; titolo: string; punti: number }[]
  voti_piatti: { persona: string; piatto: string; risposta: string; giusta: boolean }[]
  foto: Foto[]
}

/** Ogni metodo, se non riesce, rifiuta con ErroreApi: il testo per lo schermo è messaggio(codice). */
export interface Api {
  // Ingresso
  /**
   * Crea l'accesso anonimo se manca. Ripeterla con gli stessi dati dopo una risposta persa è sicuro.
   * Senza nickname resta quello che la persona ha già.
   */
  entra(codice: string, nome: string, cognome: string, pin?: string, nickname?: string): Promise<Ingresso>
  /** Riesce sempre su questo telefono, anche senza rete, e non aspetta la revoca sul server. */
  esci(): Promise<void>

  // Letture
  /** null se questo telefono non è collegato a nessuno (serve l'ingresso) e, sempre, per la regia. */
  mioProfilo(): Promise<Persona | null>
  /** Dalla più recente; a pari anno la serata vera prima della prova. Per la regia, tutte. */
  mieEdizioni(): Promise<MiaEdizione[]>
  edizioneInCorso(): Promise<MiaEdizione | null>
  canzoni(edizione: string): Promise<Canzone[]>
  mioVoto(edizione: string): Promise<Voto>
  /** Per canzone, solo dove c'è. Le legge solo chi le ha scritte: per la regia nessuna. */
  mieNote(edizione: string): Promise<Record<string, string>>
  /** Dalla più recente. */
  foto(edizione: string): Promise<Foto[]>
  risultati(edizione: string): Promise<Risultato[]>
  risultatoUfficiale(edizione: string): Promise<string[] | null>
  classificaGenerale(): Promise<RigaGenerale[]>
  showVista(edizione: string): Promise<VistaShow>
  /**
   * Chiama `quando` ogni volta che conviene rileggere: a ogni modifica, a ogni riconnessione, al ritorno
   * in primo piano e ogni 3 secondi durante lo show. Restituisce la funzione che smette.
   */
  segui(edizione: string, quando: () => void): () => void
  /** Indirizzo temporaneo di un file. */
  collegamentoFoto(spazio: Spazio, percorso: string): Promise<string>

  // Ospite
  votaTop5(edizione: string, posto: number, canzone: string | null): Promise<void>
  chiudiVoto(edizione: string, gioco: Gioco): Promise<void>
  /** Anche a voto chiuso e a serata conclusa. Al massimo 300 caratteri, spazi ai bordi esclusi; vuoto toglie la nota. */
  annotaCanzone(canzone: string, testo: string): Promise<void>
  /**
   * Carica foto e miniatura, già ridotte, e le registra; restituisce l'id della foto. `file` è un UUID scelto
   * da chi chiama: per ritentare si usa lo stesso, così la foto non si raddoppia.
   */
  caricaFoto(edizione: string, file: string, immagine: Blob, miniatura: Blob): Promise<string>
  registraFoto(edizione: string, percorso: string, miniatura: string): Promise<string>
  /** Carica la propria foto, già ridotta, e toglie quella di prima. Restituisce il percorso. */
  caricaProfilo(immagine: Blob): Promise<string>
  /** null toglie la foto. */
  impostaFotoProfilo(percorso: string | null): Promise<void>
  /** Il proprio. Al massimo 20 caratteri, spazi ai bordi esclusi; vuoto lo toglie. */
  impostaNickname(nickname: string): Promise<void>
  /** Anche la regia, su qualsiasi foto. */
  eliminaFoto(foto: string): Promise<void>

  // Regia
  /** Rifiuta con `accesso_errato` o, se l'account è valido ma non è quello della regia, con `non_regia`. */
  accediRegia(email: string, password: string): Promise<void>
  /** Vero se su questo dispositivo la regia è già entrata. */
  accessoRegia(): Promise<boolean>
  segreti(edizione: string): Promise<Segreti>
  creaEdizione(anno: number, prova: boolean): Promise<string>
  impostaStato(edizione: string, stato: 'preparazione' | 'in_corso'): Promise<void>
  rigeneraCodice(edizione: string): Promise<{ codice: string; codice_casa: string }>
  azzeraPin(persona: string): Promise<void>
  /** Il nickname vuoto toglie quello che c'è. */
  rinominaPersona(persona: string, nome: string, cognome: string, nickname: string): Promise<void>
  rimuoviPartecipante(edizione: string, persona: string): Promise<void>
  eliminaPersona(persona: string): Promise<void>
  eliminaProva(edizione: string): Promise<void>
  impostaVotazione(edizione: string, gioco: Gioco, aperta: boolean): Promise<void>
  /** Le scelte restano. Se il voto è già aperto non cambia nulla. */
  riapriVoto(edizione: string, persona: string, gioco: Gioco): Promise<void>
  escludiGioco(edizione: string, gioco: Gioco, escluso: boolean): Promise<void>
  impostaCanzoni(edizione: string, righe: RigaCanzone[]): Promise<void>
  impostaRisultato(edizione: string, canzoni: string[]): Promise<void>
  statoSerata(edizione: string): Promise<StatoOspite[]>
  showAzione(edizione: string, versione: number, azione: AzioneShow, persona?: string): Promise<VistaShow>
  salvaEdizione(edizione: string): Promise<void>
  /** Anche a serata conclusa. Non è un passo dello show. */
  impostaAudio(edizione: string, audio: { effetti: boolean; musica: boolean }): Promise<void>
  chiudiFoto(edizione: string, chiuse: boolean): Promise<void>
  spazioUsato(): Promise<number>
  copiaSerata(edizione: string): Promise<CopiaSerata>
}
