import { describe, expect, it } from 'vitest'
import { apriFesta, ESTRANEO, REGIA, righe, uid } from './aiuti'

const [T1, T2, T3] = [uid(11), uid(12), uid(13)] // telefoni

const { db, chiama, leggi, codici, concludi, canzoni, votaTop5 } = await apriFesta([T1, T2, T3])

async function serata() {
  const id = await chiama<string>(REGIA, 'crea_edizione', 2027, false)
  await chiama(REGIA, 'imposta_stato', id, 'in_corso')
  const { codice } = await codici(id)
  const entra = (tel: string, nickname: string | null, pin: string | null = '123456') =>
    chiama<{ esito: string; persona: string }>(tel, 'entra', codice, nickname, pin)
  return { id, entra }
}
const nickname = async (persona: string) =>
  (await db.admin<{ nome: string }>('select nome from persone where id = $1', [persona]))[0]!.nome
const imposta = (chi: string | null, valore: string | null) => chiama(chi, 'imposta_nickname', valore)

const VENTI = 'àèìòù ÈÌÒ🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤🎤'
const NON_VALIDI = [
  null, '', ' ', '\u00a0', '\u0301', `${VENTI}a`, `${VENTI}🎤`, 'a\u0007b', '\u0085\u009f', 'a\u202eb', '\u200b',
]

it('entrando: da 1 a 20 caratteri, contati dopo aver ripulito; se non è valido non si crea nulla', async () => {
  await db.prova(async () => {
    const { entra } = await serata()
    expect([...VENTI]).toHaveLength(20)
    for (const no of NON_VALIDI) {
      expect((await entra(T1, no)).esito, JSON.stringify(no)).toBe('dati_non_validi')
      // Anche prima di chiedere il PIN: così si corregge subito.
      expect((await entra(T1, no, null)).esito, JSON.stringify(no)).toBe('dati_non_validi')
    }
    expect(await db.admin('select 1 from persone')).toEqual([])
    expect(await nickname((await entra(T1, `  ${VENTI} `)).persona)).toBe(VENTI)
    // Gli spazi in mezzo vanno bene. Le emoji composte sono unite da un carattere invisibile, che quindi va bene.
    expect(await nickname((await entra(T2, ' Il \t\u00a0 Re del  Glitter\n')).persona)).toBe('Il Re del Glitter')
    expect(await nickname((await entra(T3, '👩‍🎤')).persona)).toBe('👩‍🎤')
  })
})

it('chi lo cambia rientra con quello nuovo, e quello vecchio torna libero', async () => {
  await db.prova(async () => {
    const { entra } = await serata()
    const { persona } = await entra(T1, 'Ciccio')
    await imposta(T1, 'Panza')
    expect(await entra(T2, 'panza')).toMatchObject({ esito: 'ok', persona })
    expect((await entra(T3, 'Ciccio', null)).esito).toBe('pin_da_creare')
  })
})

describe('imposta_nickname', () => {
  it('ognuno cambia solo il proprio, anche a serata conclusa; non si toglie e non può essere di un altro', async () => {
    await db.prova(async () => {
      const { id, entra } = await serata()
      const mario = (await entra(T1, 'Mario')).persona
      const anna = (await entra(T2, 'La Nina')).persona
      await imposta(T1, ' Il  Ciccio ')
      expect(await nickname(mario)).toBe('Il Ciccio')
      await concludi(id)
      await imposta(T1, VENTI)
      for (const no of NON_VALIDI) await expect(imposta(T1, no)).rejects.toThrow('dati_non_validi')
      await expect(imposta(T1, 'LA  NINÀ')).rejects.toThrow('nickname_occupato')
      expect(await nickname(mario)).toBe(VENTI)
      expect(await nickname(anna)).toBe('La Nina')
    })
  })

  it('rifiuta chi non è un ospite: telefono non collegato, regia, altro account, anon', async () => {
    await db.prova(async () => {
      await (await serata()).entra(T1, 'Ciccio')
      for (const chi of [T2, REGIA, ESTRANEO]) await expect(imposta(chi, 'X')).rejects.toThrow('non_autorizzato')
      await expect(imposta(null, 'X')).rejects.toThrow('permission denied')
      await expect(leggi(T1, "update persone set nome = 'X'")).rejects.toThrow('permission denied')
      expect(await db.admin('select nome from persone')).toEqual([{ nome: 'Ciccio' }])
    })
  })
})

it('arriva ovunque si nomina qualcuno, senza che resti traccia di nome e cognome, e a nessun altro', async () => {
  await db.prova(async () => {
    const { id, entra } = await serata()
    await chiama(REGIA, 'imposta_canzoni', id, righe(8))
    await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
    const mario = (await entra(T1, 'Ciccio')).persona
    const anna = (await entra(T2, 'Nina')).persona
    const c = (await canzoni(REGIA, id)).slice(0, 7)
    for (const tel of [T1, T2]) await votaTop5(tel, id, c)
    await chiama(REGIA, 'imposta_risultato', id, c)

    type Nomi = { nome: string }
    const nomi = (righe: Nomi[]) => {
      for (const r of righe) expect(r).not.toHaveProperty('cognome')
      return righe.map((r) => r.nome).sort()
    }
    const TUTTI = ['Ciccio', 'Nina']
    for (const chi of [T1, T2, REGIA]) expect(nomi(await leggi<Nomi>(chi, 'select * from persone'))).toEqual(TUTTI)
    for (const chi of [T3, ESTRANEO]) expect(await leggi(chi, 'select * from persone')).toEqual([])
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
    expect(corrente.nome).toBe('Nina')
    expect(nomi(classifica)).toEqual(TUTTI)

    await chiama(REGIA, 'salva_edizione', id)
    expect(nomi(await chiama(T2, 'classifica_generale'))).toEqual(TUTTI)
    await expect(chiama(T3, 'classifica_generale')).rejects.toThrow('non_autorizzato')
    expect(nomi((await chiama<{ persone: Nomi[] }>(REGIA, 'copia_serata', id)).persone)).toEqual(TUTTI)
    // Un nickname cambiato dopo vale anche per le serate passate.
    await imposta(T1, 'Panza')
    expect(nomi(await leggi<Nomi>(T2, 'select p.nome from risultati r join persone p on p.id = r.persona'))).toEqual(['Nina', 'Panza'])
  })
})
