import { dallaPiuRecente } from '../lib/edizioni'
import { ErroreApi } from '../lib/errori'
import { POSTI } from '../lib/punti'
import { leggiPagina } from '../lib/ufficiale'
import { edizioneFinta, nicknameFinto, type ApiFinta } from './finta'
import { regiaPiatti, soluzioniDi } from './fintaPiatti'
import { azioneFinta, escludiFinta, iniziato, puntiPosto, salvaFinta, togliPassi, vistaFinta, votoDi } from './fintaShow'
import type { Gioco } from './tipi'

/** Gli account inventati della modalità finta: solo il primo è quello della regia. */
export const ACCOUNT_FINTI = [
  { email: 'regia@esempio.test', password: 'parola-finta', regia: true },
  { email: 'altro@esempio.test', password: 'parola-finta', regia: false },
]

/** L'Api della regia sullo stesso stato di quella dell'ospite: ciò che fa una, l'altra lo vede. */
export function regiaFinta(ospite: ApiFinta): ApiFinta {
  const { stato, avvisa } = ospite
  let contatore = 0
  const no = (codice: string): never => {
    throw new ErroreApi(codice)
  }
  const esigi = () => void (stato.regiaDentro || no('non_autorizzato'))
  const edizione = (id: string) => {
    esigi()
    return stato.edizioni.find((e) => e.id === id) ?? no('dati_non_validi')
  }
  const daCambiare = (id: string) => {
    const e = edizione(id)
    return e.stato === 'conclusa' ? no('edizione_conclusa') : e
  }
  const persona = (id: string) => {
    esigi()
    return stato.persone.find((p) => p.id === id) ?? no('dati_non_validi')
  }
  const showIniziato = (id: string, gioco: Gioco) => edizione(id).in_rivelazione === gioco || iniziato(stato, id, `avvia_${gioco}`)
  const risposte = (ed: string, chi: string) => stato.risposte[ed]?.[chi] ?? {}
  const voti = (ed: string, chi: string) => votoDi(stato, ed, chi)
  const partecipanti = (ed: string) => stato.partecipazioni.filter((p) => p.edizione === ed)
  const codiciNuovi = () => {
    const n = String(++contatore).padStart(3, '2')
    return { codice: `NUOVA${n}`, codice_casa: `CASAN${n}` }
  }
  const togliVoti = (ed: string, chi: string) => {
    if (chi === stato.io) delete stato.voti[ed]
    delete stato.votiAltrui[ed]?.[chi]
    delete stato.risposte[ed]?.[chi]
    stato.canzoni[ed]?.forEach((c) => delete stato.note[chi]?.[c.id])
    stato.foto[ed] = (stato.foto[ed] ?? []).filter((f) => f.autore !== chi)
  }

  return {
    ...ospite,
    async accediRegia(email, password) {
      const account = ACCOUNT_FINTI.find((a) => a.email === email && a.password === password) ?? no('accesso_errato')
      if (!account.regia) no('non_regia')
      stato.regiaDentro = true
    },
    accessoRegia: async () => stato.regiaDentro,
    async esci() {
      stato.regiaDentro = false
    },

    mioProfilo: async () => null,
    mieNote: async () => ({}),
    mieRisposte: async () => ({}),
    soluzioni: async (ed) => soluzioniDi(stato, ed),
    votaPiatto: async () => no('non_autorizzato'),
    annotaCanzone: async () => no('non_autorizzato'),
    impostaNickname: async () => no('non_autorizzato'),
    async mieEdizioni() {
      esigi()
      return stato.edizioni.map((e) => ({ ...e, partecipazione: null })).sort(dallaPiuRecente)
    },
    async edizioneInCorso() {
      return (await this.mieEdizioni()).find((e) => e.stato === 'in_corso') ?? null
    },
    async segreti(ed) {
      edizione(ed)
      const { codice, codice_casa } = stato.codici.find((c) => c.edizione === ed) ?? no('dati_non_validi')
      return {
        codice, codice_casa, risultato: stato.ufficiali[ed] ?? null,
        risultato_auto: stato.autoAcceso[ed] ?? false, risultato_letto: stato.letti[ed] ?? null,
      }
    },

    async creaEdizione(anno, prova) {
      esigi()
      if (!(anno >= 2000 && anno <= 2100)) no('dati_non_validi')
      if (!prova && stato.edizioni.some((e) => e.anno === anno && !e.prova)) no('anno_gia_presente')
      const id = `edizione-${++contatore}`
      stato.edizioni.push(edizioneFinta({ id, anno, prova, stato: 'preparazione' }))
      stato.codici.push({ edizione: id, ...codiciNuovi() })
      return id
    },
    async impostaStato(ed, nuovo) {
      const e = daCambiare(ed)
      if (nuovo === 'in_corso' && stato.edizioni.some((x) => x !== e && x.stato === 'in_corso')) no('altra_serata_in_corso')
      e.stato = nuovo
      avvisa()
    },
    async rigeneraCodice(ed) {
      edizione(ed)
      const codici = codiciNuovi()
      Object.assign(stato.codici.find((c) => c.edizione === ed)!, codici)
      return codici
    },
    async azzeraPin(chi) {
      persona(chi).pin = null
      if (stato.io === chi) stato.io = null
    },
    async rinominaPersona(chi, nickname) {
      const p = persona(chi)
      p.nome = nicknameFinto(stato.persone, nickname, p)
    },
    async rimuoviPartecipante(ed, chi) {
      daCambiare(ed)
      if (!partecipanti(ed).some((p) => p.persona === chi)) no('dati_non_validi')
      stato.partecipazioni = stato.partecipazioni.filter((p) => p.edizione !== ed || p.persona !== chi)
      togliVoti(ed, chi)
      togliPassi(stato, ed, chi)
      avvisa()
    },
    async eliminaProva(ed) {
      if (!edizione(ed).prova) no('non_autorizzato')
      const sue = partecipanti(ed).map((p) => p.persona)
      sue.forEach((chi) => togliVoti(ed, chi))
      stato.partecipazioni = stato.partecipazioni.filter((p) => p.edizione !== ed)
      stato.persone = stato.persone.filter((p) => !sue.includes(p.id) || stato.partecipazioni.some((x) => x.persona === p.id))
      stato.edizioni = stato.edizioni.filter((e) => e.id !== ed)
      stato.codici = stato.codici.filter((c) => c.edizione !== ed)
      delete stato.piatti[ed]
      avvisa()
    },
    async impostaVotazione(ed, gioco: Gioco, aperta) {
      const e = daCambiare(ed)
      if (aperta && (gioco === 'top5' ? e.top5_esclusa : e.piatti_esclusa)) no('gioco_escluso')
      if (aperta && showIniziato(ed, gioco)) no('show_iniziato')
      e[gioco === 'top5' ? 'top5_aperta' : 'piatti_aperta'] = aperta
      avvisa()
    },
    async riapriVoto(ed, chi, gioco) {
      const e = daCambiare(ed)
      if (showIniziato(ed, gioco)) no('show_iniziato')
      if (!(gioco === 'top5' ? e.top5_aperta : e.piatti_aperta)) no('votazione_chiusa')
      const sua = partecipanti(ed).find((p) => p.persona === chi) ?? no('dati_non_validi')
      sua[gioco === 'top5' ? 'top5_chiuso' : 'piatti_chiuso'] = false
      avvisa()
    },
    async escludiGioco(ed, gioco, escluso) {
      escludiFinta(stato, daCambiare(ed), gioco, escluso)
      avvisa()
    },
    async impostaFuoriPiatti(ed, chi, fuori) {
      daCambiare(ed)
      if (showIniziato(ed, 'piatti')) no('show_iniziato')
      const sua = partecipanti(ed).find((p) => p.persona === chi) ?? no('dati_non_validi')
      sua.fuori_piatti = fuori
      avvisa()
    },
    ...regiaPiatti(stato, daCambiare),
    async impostaPuntiPiatto(ed, punti) {
      esigi()
      if (!(Number.isInteger(punti) && punti >= 1 && punti <= 100)) no('dati_non_validi')
      const e = daCambiare(ed)
      if (showIniziato(ed, 'piatti')) no('show_iniziato')
      e.punti_piatto = punti
      avvisa()
    },
    async impostaNomeGioco(ed, nome) {
      esigi()
      const pulito = nome.replace(/\s+/g, ' ').trim()
      if (!pulito || pulito.length > 40) no('dati_non_validi')
      daCambiare(ed).nome_gioco2 = pulito
      avvisa()
    },
    async impostaCanzoni(ed, righe) {
      daCambiare(ed)
      const tolte = (stato.canzoni[ed] ?? []).filter((c) => !righe.some((r) => r.id === c.id)).map((c) => c.id)
      const votate = partecipanti(ed).flatMap((p) => voti(ed, p.persona))
      if (tolte.some((id) => votate.includes(id))) no('canzone_votata')
      if (tolte.some((id) => stato.ufficiali[ed]?.includes(id))) no('canzone_nel_risultato')
      stato.canzoni[ed] = righe
        .map((r) => ({ ...r, id: r.id ?? `canzone-nuova-${++contatore}` }))
        .sort((a, b) => a.ordine - b.ordine)
    },
    async impostaRisultato(ed, canzoni) {
      if (edizione(ed).stato !== 'conclusa' && showIniziato(ed, 'top5')) no('show_iniziato')
      const buone = new Set(canzoni.filter((id) => stato.canzoni[ed]?.some((c) => c.id === id)))
      if (canzoni.length !== POSTI || buone.size !== POSTI) no('dati_non_validi')
      stato.ufficiali[ed] = [...canzoni]
      stato.autoAcceso[ed] = false
      delete stato.letti[ed]
    },
    paginaFinale: async (anno) => stato.pagina ?? leggiPagina(anno),
    async risultatoAutomatico(ed, canzoni) {
      daCambiare(ed)
      if (!stato.autoAcceso[ed]) return
      await this.impostaRisultato(ed, canzoni)
      stato.autoAcceso[ed] = true
      stato.letti[ed] = new Date().toISOString()
    },
    async impostaRisultatoAuto(ed, acceso) {
      daCambiare(ed)
      stato.autoAcceso[ed] = acceso
    },
    async statoSerata(ed) {
      edizione(ed)
      return partecipanti(ed)
        .map((p) => {
          const { id, nome, foto } = persona(p.persona)
          return {
            persona: id, nome, foto, presente: p.presente,
            top5_scelti: voti(ed, id).filter(Boolean).length, top5_chiuso: p.top5_chiuso,
            piatti_scelti: Object.keys(risposte(ed, id)).length, piatti_chiuso: p.piatti_chiuso,
            fuori_piatti: !!p.fuori_piatti,
          }
        })
        .sort((a, b) => a.nome.localeCompare(b.nome))
    },

    async showVista(ed) {
      edizione(ed)
      return stato.viste[ed] ?? vistaFinta(stato, ed)
    },
    async showAzione(ed, versione, azione, persona) {
      edizione(ed)
      const vista = azioneFinta(stato, ed, versione, azione, persona)
      avvisa()
      return vista
    },
    async salvaEdizione(ed) {
      edizione(ed)
      salvaFinta(stato, ed)
      avvisa()
    },
    async impostaAudio(ed, { effetti, musica }) {
      Object.assign(edizione(ed), { audio_effetti: effetti, audio_musica: musica })
      avvisa()
    },
    async impostaVoce(ed, { voce }) {
      Object.assign(edizione(ed), { audio_voce: voce })
      avvisa()
    },
    async chiudiFoto(ed, chiuse) {
      edizione(ed).foto_aperte = !chiuse
      avvisa()
    },
    async spazioUsato() {
      esigi()
      return stato.spazio
    },
    async copiaSerata(ed) {
      const { id, anno, prova, stato: fase, top5_esclusa, piatti_esclusa } = edizione(ed)
      if (fase !== 'conclusa') no('edizione_non_conclusa')
      const canzone = (id: string) => {
        const { paese, artista, titolo } = stato.canzoni[ed]!.find((c) => c.id === id)!
        return { paese, artista, titolo }
      }
      const persone = (await ospite.risultati(ed))
        .map(({ foto: _, ...riga }) => riga)
        .sort((a, b) => a.nome.localeCompare(b.nome))
      return {
        edizione: { id, anno, prova, top5_esclusa, piatti_esclusa },
        risultato: (stato.ufficiali[ed] ?? []).map((c, i) => ({ posto: i + 1, ...canzone(c) })),
        persone,
        voti_top5: persone.flatMap(({ persona }) => voti(ed, persona).flatMap((c, i) =>
          c ? [{ persona, posto: i + 1, ...canzone(c), punti: puntiPosto(stato, ed, i + 1, c) }] : [])),
        voti_piatti: persone.flatMap(({ persona }) => (stato.piatti[ed] ?? []).flatMap(({ id, nome, opzioni, giusta }) => {
          const sua = opzioni.find((o) => o.id === risposte(ed, persona)[id])
          return sua ? [{ persona, piatto: nome, risposta: sua.testo, giusta: sua.id === giusta }] : []
        })),
        foto: [...(stato.foto[ed] ?? [])].sort((a, b) => a.creata.localeCompare(b.creata)),
      }
    },
  }
}
