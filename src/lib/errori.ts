export class ErroreApi extends Error {
  constructor(readonly codice: string) {
    super(codice)
    this.name = 'ErroreApi'
  }
}

export function codiceDi(errore: unknown): string {
  if (errore instanceof ErroreApi) return errore.codice
  // Un difetto del programma: sullo schermo il testo generico, il dettaglio a chi sviluppa.
  console.error(errore)
  return 'sconosciuto'
}

const TESTI = new Map(
  Object.entries({
    // Collegamento
    rete: 'Manca il collegamento. Controlla la rete e riprova',
    archivio_in_pausa: "L'archivio sta dormendo, avvisa la regia",
    troppe_richieste: 'Troppe richieste tutte insieme. Aspetta un minuto e riprova',

    // Ingresso
    codice_errato: 'Questo codice non va bene. Controllalo o chiedilo alla regia',
    serata_chiusa: 'Con questo codice ora non si entra. Chiedi alla regia',
    pin_da_creare: 'Prima volta qui? Scegli un PIN di 4 cifre e tienilo a mente: ti servirà per rientrare',
    pin_richiesto: 'Sei già stato qui? Scrivi il tuo PIN. Se è la prima volta, questo nickname è già di un altro: scegline uno diverso',
    nickname_occupato: 'Questo nickname è già di un altro ospite. Scegline uno diverso',
    pin_errato: 'Il PIN non è giusto. Riprova',
    bloccato: 'Troppi tentativi. Riprova fra 10 minuti o chiedi alla regia',

    // Tutti
    non_autorizzato: 'Non puoi fare questa operazione',
    dati_non_validi: 'Qualcosa nei dati non va. Controlla e riprova',
    edizione_conclusa: 'La serata è già conclusa',

    // Voto
    votazione_chiusa: 'In questo momento non si può votare: la votazione è chiusa',
    voto_gia_chiuso: 'Hai già chiuso la tua votazione',
    voto_incompleto: 'Il voto non è completo: manca ancora qualche scelta',
    canzone_gia_scelta: 'Hai già messo questa canzone in un altro posto',
    solo_alla_festa: 'Questo gioco è solo per chi è alla festa',
    fuori_dal_gioco: 'La regia ti ha segnato fuori dal Gioco della serata',

    // Foto
    foto_illeggibile: "Questa foto non si apre. Provane un'altra",
    foto_lenta: 'Ci mette troppo: potrebbe ancora arrivare da sola. Se riprovi non si raddoppia',
    foto_chiuse: 'Il caricamento delle foto è chiuso',

    // Regia
    accesso_errato: 'Email o password non sono giuste',
    non_regia: 'Questo account non è quello della regia',
    anno_gia_presente: "C'è già un'edizione per questo anno",
    altra_serata_in_corso: "C'è già un'altra serata in corso",
    // Solo delle prime versioni del database, quando si entrava con nome e cognome.
    nome_gia_presente: "C'è già una persona con questo nome",
    gioco_escluso: 'Questo gioco è escluso dalla serata',
    canzone_votata: 'Non puoi togliere una canzone che qualcuno ha già votato',
    canzone_nel_risultato: 'Non puoi togliere una canzone che è nel risultato della finale',
    ingrediente_gia_dichiarato: 'Uno dei possibili ingredienti è già fra quelli visibili',
    piatti_gia_votati: 'Qualcuno ha già risposto a questo piatto: i possibili ingredienti non si cambiano più',
    show_iniziato: 'Lo show è già iniziato: ora non si può fare',
    azione_non_permessa: 'In questo momento dello show non si può fare',
    show_non_finito: 'Prima di salvare bisogna finire lo show',
    edizione_non_conclusa: 'Prima bisogna salvare la serata nello storico',
  }),
)

/** Il testo per lo schermo, senza punto finale. Un codice sconosciuto non mostra mai nulla di tecnico. */
export function messaggio(codice: string): string {
  return TESTI.get(codice) ?? 'Qualcosa non ha funzionato. Riprova fra poco'
}
