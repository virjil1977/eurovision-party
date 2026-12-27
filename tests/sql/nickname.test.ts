import { describe, expect, it } from 'vitest'
import { apriFesta, ESTRANEO, REGIA, righe, uid } from './aiuti'

const [T1, T2, T3] = [uid(11), uid(12), uid(13)] // telefoni

const { db, chiama, leggi, codici, concludi, canzoni, votaTop5 } = await apriFesta([T1, T2, T3])

interface Dati {
  nome?: string
  pin?: string | null
  /** Assente: come il sito di prima, che non lo conosce. */
  nickname?: string | null
  codice?: string
}

async function serata(anno = 2027) {
  const id = await chiama<string>(REGIA, 'crea_edizione', anno, false)
  await chiama(REGIA, 'imposta_stato', id, 'in_corso')
  const { codice } = await codici(id)
  /** Di partenza è Mario Rossi, con il suo PIN. */
  const entra = async (tel: string, { nome = 'Mario', pin = '1234', codice: altro = codice, nickname }: Dati = {}) =>
    chiama<{ esito: string; persona: string }>(tel, 'entra', altro, nome, 'Rossi', pin, ...(nickname === undefined ? [] : [nickname]))
  return { id, codice, entra }
}
const nickname = async (persona: string) =>
  (await db.admin<{ nickname: string | null }>('select nickname from persone where id = $1', [persona]))[0]!.nickname
const imposta = (chi: string | null, valore: string | null) => chiama(chi, 'imposta_nickname', valore)

const VENTI = 'àèìòùÀÈÌÒ🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤'

describe('entrando', () => {
  it('chi è nuovo può averlo o no; gli spazi si ripuliscono come nei nomi', async () => {
    await db.prova(async () => {
      const { entra } = await serata()
      const mario = await entra(T1, { nickname: ' Il \t\u00a0 Ciccio\n' })
      const anna = await entra(T2, { nome: 'Anna' })
      const lia = await entra(T3, { nome: 'Lia', nickname: ' \u00a0' })
      expect([mario.esito, anna.esito, lia.esito]).toEqual(['ok', 'ok', 'ok'])
      expect(await nickname(mario.persona)).toBe('Il Ciccio')
      expect(await nickname(anna.persona)).toBeNull()
      expect(await nickname(lia.persona)).toBeNull()
    })
  })

  it('tornando senza scriverlo resta; con uno diverso cambia', async () => {
    await db.prova(async () => {
      const { entra } = await serata()
      const { persona } = await entra(T1, { nickname: 'Ciccio' })
      for (const vuoto of [undefined, null, '', '  ']) {
        expect(await entra(T2, { nickname: vuoto })).toMatchObject({ esito: 'ok', persona })
        expect(await nickname(persona)).toBe('Ciccio')
      }
      expect(await entra(T2, { nickname: 'Panza' })).toMatchObject({ esito: 'ok', persona })
      expect(await nickname(persona)).toBe('Panza')
    })
  })

  it('non serve a riconoscere la persona, e due possono avere lo stesso', async () => {
    await db.prova(async () => {
      const { entra } = await serata()
      const mario = await entra(T1, { nickname: 'Ciccio' })
      const anna = await entra(T2, { nome: 'Anna', nickname: 'Ciccio' })
      expect(anna.esito).toBe('ok')
      expect(anna.persona).not.toBe(mario.persona)
      expect((await entra(T3, { nome: 'Ciccio', pin: null })).esito).toBe('pin_da_creare')
    })
  })

  it('se non si entra non cambia: PIN mancante o errato, nome bloccato, codice errato, serata chiusa', async () => {
    await db.prova(async () => {
      const { id, entra } = await serata()
      const { persona } = await entra(T1, { nickname: 'Ciccio' })
      const prova = async (dati: Dati, esito: string) => {
        expect((await entra(T2, { nickname: 'Altro', ...dati })).esito).toBe(esito)
        expect(await nickname(persona)).toBe('Ciccio')
      }
      await prova({ pin: null }, 'pin_richiesto')
      await prova({ codice: 'SBAGLIAT' }, 'codice_errato')
      for (let i = 0; i < 5; i++) await prova({ pin: '0000' }, 'pin_errato')
      await prova({}, 'bloccato')
      await chiama(REGIA, 'imposta_stato', id, 'preparazione')
      await prova({}, 'serata_chiusa')
    })
  })

  it('a serata conclusa chi non c’era non lo cambia', async () => {
    await db.prova(async () => {
      const vecchia = await serata(2027)
      await concludi(vecchia.id)
      const { entra } = await serata(2028)
      const { persona } = await entra(T1, { nickname: 'Ciccio' })
      expect((await vecchia.entra(T1, { nickname: 'Altro' })).esito).toBe('serata_chiusa')
      expect(await nickname(persona)).toBe('Ciccio')
    })
  })

  it('al massimo 20 caratteri, contati dopo aver ripulito; se non è valido non si entra e non si crea nulla', async () => {
    await db.prova(async () => {
      const { entra } = await serata()
      expect([...VENTI]).toHaveLength(20)
      for (const no of [`${VENTI}a`, `${VENTI}🎤`, 'a\u0007b', '\u0085\u009f', 'a\u202eb', '\u200b']) {
        expect((await entra(T1, { nickname: no })).esito, JSON.stringify(no)).toBe('dati_non_validi')
        // Anche prima di chiedere il PIN: così si corregge subito.
        expect((await entra(T1, { nickname: no, pin: null })).esito, JSON.stringify(no)).toBe('dati_non_validi')
      }
      expect(await db.admin('select 1 from persone')).toEqual([])
      const { persona } = await entra(T1, { nickname: `  ${VENTI} ` })
      expect(await nickname(persona)).toBe(VENTI)
      // Le emoji composte sono unite da un carattere invisibile, che quindi va bene.
      await entra(T1, { nickname: '👩‍🎤' })
      expect(await nickname(persona)).toBe('👩‍🎤')
    })
  })
})

describe('il sito di prima, durante la pubblicazione', () => {
  it('chiama con i nomi dei parametri che conosce: c’è una versione sola di ogni funzione, e il nickname resta', async () => {
    await db.prova(async () => {
      expect(
        await db.admin(
          `select proname, count(*)::int as quante from pg_proc
            where pronamespace = 'public'::regnamespace and proname in ('entra', 'rinomina_persona') group by 1 order by 1`,
        ),
      ).toEqual([{ proname: 'entra', quante: 1 }, { proname: 'rinomina_persona', quante: 1 }])

      const { codice, entra } = await serata()
      const { persona } = await entra(T1, { nickname: 'Ciccio' })
      const [r] = await leggi<{ v: object }>(
        T2, "select public.entra(p_codice => $1, p_nome => 'Mario', p_cognome => 'Rossi', p_pin => '1234') as v", [codice],
      )
      expect(r!.v).toMatchObject({ esito: 'ok', persona })
      await leggi(REGIA, "select public.rinomina_persona(p_persona => $1, p_nome => 'Maria', p_cognome => 'Rossi')", [persona])
      expect(await db.admin('select nome, nickname from persone')).toEqual([{ nome: 'Maria', nickname: 'Ciccio' }])
    })
  })
})

describe('imposta_nickname', () => {
  it('ognuno aggiunge, cambia e toglie solo il proprio, anche a serata conclusa', async () => {
    await db.prova(async () => {
      const { id, entra } = await serata()
      const mario = (await entra(T1)).persona
      const anna = (await entra(T2, { nome: 'Anna', nickname: 'Nina' })).persona
      await imposta(T1, ' Il  Ciccio ')
      expect(await nickname(mario)).toBe('Il Ciccio')
      await concludi(id)
      await imposta(T1, VENTI)
      expect(await nickname(mario)).toBe(VENTI)
      for (const no of [`${VENTI}a`, 'a\u0007b']) await expect(imposta(T1, no)).rejects.toThrow('dati_non_validi')
      expect(await nickname(mario)).toBe(VENTI)
      await imposta(T1, ' ')
      expect(await nickname(mario)).toBeNull()
      expect(await nickname(anna)).toBe('Nina')
    })
  })

  it('rifiuta chi non è un ospite: telefono non collegato, regia, altro account, anon', async () => {
    await db.prova(async () => {
      await (await serata()).entra(T1, { nickname: 'Ciccio' })
      for (const chi of [T2, REGIA, ESTRANEO]) await expect(imposta(chi, 'X')).rejects.toThrow('non_autorizzato')
      await expect(imposta(null, 'X')).rejects.toThrow('permission denied')
      await expect(leggi(T1, "update persone set nickname = 'X'")).rejects.toThrow('permission denied')
      expect(await db.admin('select nickname from persone')).toEqual([{ nickname: 'Ciccio' }])
    })
  })
})

describe('dalla regia', () => {
  it('rinomina_persona lo cambia o, vuoto, lo toglie; gli ospiti non possono', async () => {
    await db.prova(async () => {
      const { entra } = await serata()
      const { persona } = await entra(T1, { nickname: 'Ciccio' })
      const rinomina = (chi: string, valore: string | null) => chiama(chi, 'rinomina_persona', persona, 'Mario', 'Rossi', valore)
      await rinomina(REGIA, ' Panza ')
      expect(await nickname(persona)).toBe('Panza')
      await rinomina(REGIA, null)
      expect(await nickname(persona)).toBe('Panza')
      await expect(rinomina(REGIA, `${VENTI}a`)).rejects.toThrow('dati_non_validi')
      for (const chi of [T1, ESTRANEO]) await expect(rinomina(chi, 'X')).rejects.toThrow('non_autorizzato')
      expect(await nickname(persona)).toBe('Panza')
      await rinomina(REGIA, ' ')
      expect(await nickname(persona)).toBeNull()
    })
  })
})

describe('letture', () => {
  it('arriva ovunque arrivano nome e cognome, e a nessun altro', async () => {
    await db.prova(async () => {
      const { id, entra } = await serata()
      await chiama(REGIA, 'imposta_canzoni', id, righe(6))
      await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
      const mario = (await entra(T1, { nickname: 'Ciccio' })).persona
      const anna = (await entra(T2, { nome: 'Anna' })).persona
      const c = (await canzoni(REGIA, id)).slice(0, 5)
      for (const tel of [T1, T2]) await votaTop5(tel, id, c)
      await chiama(REGIA, 'imposta_risultato', id, c)

      type Nomi = { nome: string; nickname: string | null }
      const nomi = (righe: Nomi[]) => righe.map((r) => [r.nome, r.nickname]).sort()
      const TUTTI = [['Anna', null], ['Mario', 'Ciccio']]
      const persone = (chi: string) => leggi<Nomi>(chi, 'select nome, nickname from persone')
      for (const chi of [T1, T2, REGIA]) expect(nomi(await persone(chi))).toEqual(TUTTI)
      for (const chi of [T3, ESTRANEO]) expect(await persone(chi)).toEqual([])
      await expect(persone(null as never)).rejects.toThrow('permission denied')
      expect(nomi(await chiama(REGIA, 'stato_serata', id))).toEqual(TUTTI)

      type Vista = { versione: number; top5: { corrente: Nomi; classifica: Nomi[]; restanti: Nomi[] } }
      const vista = (chi: string) => chiama<Vista>(chi, 'show_vista', id)
      const fai = async (azione: string, chi?: string) =>
        chiama<Vista>(REGIA, 'show_azione', id, (await vista(REGIA)).versione, azione, chi ?? null)
      expect(nomi((await fai('avvia_top5')).top5.restanti)).toEqual(TUTTI)
      await fai('scegli', mario)
      await fai('mostra')
      await fai('scegli', anna)
      await fai('mostra')
      const { corrente, classifica } = (await vista(T2)).top5
      expect(corrente).toMatchObject({ nome: 'Anna', nickname: null })
      expect(nomi(classifica)).toEqual(TUTTI)

      await chiama(REGIA, 'salva_edizione', id)
      expect(nomi(await chiama(T2, 'classifica_generale'))).toEqual(TUTTI)
      await expect(chiama(T3, 'classifica_generale')).rejects.toThrow('non_autorizzato')
      expect(nomi((await chiama<{ persone: Nomi[] }>(REGIA, 'copia_serata', id)).persone)).toEqual(TUTTI)
      // Un nickname cambiato dopo vale anche per le serate passate.
      await imposta(T1, 'Panza')
      const risultati = await leggi<Nomi>(T2, 'select p.nome, p.nickname from risultati r join persone p on p.id = r.persona')
      expect(nomi(risultati)).toEqual([['Anna', null], ['Mario', 'Panza']])
    })
  })
})
