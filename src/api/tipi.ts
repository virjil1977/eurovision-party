// Il contratto fra le schermate e i dati. I nomi dei campi sono quelli restituiti dal database.

export type Gioco = 'top5' | 'piatti'
export type Spazio = 'foto' | 'profili' | 'piatti'

export interface Persona {
  id: string
  /** Il nickname, l'unico nome che si vede: non ce ne sono due uguali. Con il PIN serve a rientrare. */
  nome: string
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
  in_rivelazione: Gioco | null
  piatti_svelati: boolean
  /** Come si chiama il gioco della serata: lo sceglie la regia. */
  nome_gioco2: string
  /** I suoni dello schermo TV. */
  audio_effetti: boolean
  audio_musica: boolean
  /** Il presentatore. */
  audio_voce: boolean
}

export interface Partecipazione {
  presente: boolean
  top5_chiuso: boolean
  piatti_chiuso: boolean
  /** È alla festa ma non fa il Gioco della serata: lo segna la regia. */
  fuori_piatti?: boolean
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
}

/** Senza id è una canzone nuova. */
export type RigaCanzone = Omit<Canzone, 'id'> & { id?: string }

export interface Piatto {
  id: string
  ordine: number
  nome: string
  /** Quelli visibili. */
  ingredienti: string[]
  /** Percorso nello spazio `piatti`. */
  immagine: string | null
  /** I cinque possibili, già mescolati dal database. */
  opzioni: { id: string; testo: string }[]
}

/** Senza id è un piatto nuovo. */
export interface RigaPiatto {
  id?: string
  ordine: number
  nome: string
  ingredienti: string[]
  misterioso: string
  sbagliate: string[]
}

/** Per piatto, l'opzione. */
export type Risposte = Record<string, string>

/** Le canzoni dal 1° al 7° posto, sempre sette valori; null dove manca la scelta. */
export type Voto = (string | null)[]

export interface StatoOspite {
  persona: string
  nome: string
  foto: string | null
  presente: boolean
  top5_scelti: number
  top5_chiuso: boolean
  piatti_scelti: number
  piatti_chiuso: boolean
  fuori_piatti: boolean
}

/** Ciò che di un'edizione legge solo la regia. */
export interface Segreti {
  /** Del QR esposto in casa: fa entrare come presente. */
  codice: string
  /** Del link da inviare: fa entrare come da casa. */
  codice_casa: string
  /** Le canzoni dal 1° al 7° posto della finale; null finché non si inserisce. */
  risultato: string[] | null
  /** Se i primi sette si leggono da soli. Si spegne salvandoli a mano. */
  risultato_auto: boolean
  /** Quando sono arrivati da soli; null se li ha scritti la regia. */
  risultato_letto: string | null
}

export interface Risultato {
  persona: string
  nome: string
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

/** `puntiTop5` è null se la top 7 non si gioca. */
export type RigaSerata = InClassifica & { puntiTop5: number | null }

export type AzioneShow =
  | 'avvia_top5'
  | 'scegli'
  | 'mostra'
  | 'avvia_piatti'
  | 'piatto'
  | 'svela'
  | 'indietro'
  | 'ricomincia'

export interface VistaShow {
  versione: number
  fase: 'fermo' | Gioco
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
    immagine: string | null
    opzioni: string[]
    misterioso: string | null
    indovinato: Mini[]
    /** Quanti punti vale ogni ingrediente. */
    vale: number
    /** Solo prima del primo piatto: tutta la classifica Eurovision, anche con chi segue da casa o non gioca. */
    eurovision: InClassifica[]
    /** La serata: solo chi gioca, con i punti Eurovision più quelli dei piatti già svelati. */
    classifica: RigaSerata[]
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
  /** Crea l'accesso anonimo se manca. Ripeterla con gli stessi dati dopo una risposta persa è sicuro. */
  entra(codice: string, nickname: string, pin?: string): Promise<Ingresso>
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
  /** In ordine. */
  piatti(edizione: string): Promise<Piatto[]>
  /** Le risposte giuste: per la regia sempre, per un ospite solo a gioco svelato; prima, vuoto. */
  soluzioni(edizione: string): Promise<Risposte>
  /** Per la regia nessuna. */
  mieRisposte(edizione: string): Promise<Risposte>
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
  /** Solo per chi è alla festa. null toglie la risposta. */
  votaPiatto(piatto: string, opzione: string | null): Promise<void>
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
  /** Il proprio, con cui poi si rientra. Da 1 a 20 caratteri, spazi ai bordi esclusi. */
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
  rinominaPersona(persona: string, nickname: string): Promise<void>
  rimuoviPartecipante(edizione: string, persona: string): Promise<void>
  eliminaPersona(persona: string): Promise<void>
  eliminaProva(edizione: string): Promise<void>
  impostaVotazione(edizione: string, gioco: Gioco, aperta: boolean): Promise<void>
  /** Le scelte restano. Se il voto è già aperto non cambia nulla. */
  riapriVoto(edizione: string, persona: string, gioco: Gioco): Promise<void>
  escludiGioco(edizione: string, gioco: Gioco, escluso: boolean): Promise<void>
  /** Chi è alla festa ma non fa il Gioco della serata. Finché il gioco non parte; le risposte restano, ma non contano. */
  impostaFuoriPiatti(edizione: string, persona: string, fuori: boolean): Promise<void>
  impostaCanzoni(edizione: string, righe: RigaCanzone[]): Promise<void>
  impostaRisultato(edizione: string, canzoni: string[]): Promise<void>
  /** Il testo della pagina con la classifica ufficiale di quell'anno: vedi lib/ufficiale.ts. */
  paginaFinale(anno: number): Promise<string>
  /** Salva i sette letti da soli; se intanto l'automatico è stato spento non cambia nulla. */
  risultatoAutomatico(edizione: string, canzoni: string[]): Promise<void>
  impostaRisultatoAuto(edizione: string, acceso: boolean): Promise<void>
  /** Restituisce l'id. Dopo la prima risposta a quel piatto i possibili ingredienti e quello giusto non cambiano più. */
  salvaPiatto(edizione: string, piatto: RigaPiatto): Promise<string>
  /** Con le risposte e la foto. Finché il gioco non parte. */
  eliminaPiatto(piatto: string): Promise<void>
  /** Tutti i piatti, nel nuovo ordine. */
  ordinaPiatti(edizione: string, piatti: string[]): Promise<void>
  /** Carica la foto, già ridotta, e toglie quella di prima. Restituisce il percorso. */
  caricaFotoPiatto(edizione: string, piatto: string, immagine: Blob): Promise<string>
  togliFotoPiatto(piatto: string): Promise<void>
  /** Da 1 a 100, finché il gioco non parte. */
  impostaPuntiPiatto(edizione: string, punti: number): Promise<void>
  /** Da 1 a 40 caratteri, fino al salvataggio della serata. */
  impostaNomeGioco(edizione: string, nome: string): Promise<void>
  statoSerata(edizione: string): Promise<StatoOspite[]>
  showAzione(edizione: string, versione: number, azione: AzioneShow, persona?: string): Promise<VistaShow>
  salvaEdizione(edizione: string): Promise<void>
  /** Anche a serata conclusa. Non è un passo dello show. */
  impostaAudio(edizione: string, audio: { effetti: boolean; musica: boolean }): Promise<void>
  impostaVoce(edizione: string, voce: { voce: boolean }): Promise<void>
  chiudiFoto(edizione: string, chiuse: boolean): Promise<void>
  spazioUsato(): Promise<number>
  copiaSerata(edizione: string): Promise<CopiaSerata>
}
