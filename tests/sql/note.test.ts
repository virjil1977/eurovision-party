import { describe, expect, it } from 'vitest'
import { apriFesta, ESTRANEO, REGIA, riga, righe, uid } from './aiuti'

const [A, B] = [uid(11), uid(12)] // telefoni degli ospiti

const { db, chiama, leggi, concludi, entra, canzoni, votaTop5 } = await apriFesta([A, B])

/** In corso, votazioni mai aperte. Anna è alla festa, Bruno da casa. */
async function serata(prova = false) {
  const id = await chiama<string>(REGIA, 'crea_edizione', 2027, prova)
  await chiama(REGIA, 'imposta_stato', id, 'in_corso')
  await chiama(REGIA, 'imposta_canzoni', id, righe(6))
  const persone = { a: await entra(A, id, 'Anna'), b: await entra(B, id, 'Bruno', 'casa') }
  return { id, persone, canzoni: await canzoni(REGIA, id) }
}
const annota = (chi: string | null, canzone: string | null | undefined, testo: string | null) =>
  chiama(chi, 'annota_canzone', canzone, testo)
const note = async (chi: string) =>
  (await leggi<{ testo: string }>(chi, 'select testo from note_canzoni order by testo')).map((r) => r.testo)
const tutte = async () =>
  (await db.admin<{ testo: string }>('select testo from note_canzoni order by testo')).map((r) => r.testo)

describe('annota_canzone', () => {
  it('scrive, corregge e, con un testo vuoto o assente, cancella', async () => {
    await db.prova(async () => {
      const { canzoni: [c1, c2, c3] } = await serata()
      await annota(A, c1, 'Che voce')
      await annota(A, c2, 'Mah')
      await annota(A, c3, 'Da rivedere')
      await annota(A, c1, 'Che voce!')
      expect(await note(A)).toEqual(['Che voce!', 'Da rivedere', 'Mah'])
      await annota(A, c1, ' \n\t\u00a0')
      await annota(A, c2, null)
      expect(await tutte()).toEqual(['Da rivedere'])
      // Già cancellata: va bene lo stesso.
      await annota(A, c1, '')
    })
  })

  it('toglie gli spazi ai bordi e lascia quelli dentro, a capo compresi', async () => {
    await db.prova(async () => {
      const { canzoni: [c1] } = await serata()
      await annota(A, c1, '\n  Prima riga\n\n  seconda  riga \u00a0\n')
      expect(await note(A)).toEqual(['Prima riga\n\n  seconda  riga'])
    })
  })

  it.each(['a', 'è', '🎤'])('300 caratteri sì e 301 no: «%s» vale uno', async (lettera) => {
    await db.prova(async () => {
      const { canzoni: [c1] } = await serata()
      await annota(A, c1, ` ${lettera.repeat(300)} `)
      await expect(annota(A, c1, lettera.repeat(301))).rejects.toThrow('dati_non_validi')
      expect(await note(A)).toEqual([lettera.repeat(300)])
    })
  })

  it('non dipende dal voto: aperto, chiuso, o a serata conclusa', async () => {
    await db.prova(async () => {
      const { id, canzoni: c } = await serata()
      await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
      await annota(A, c[0], 'aperto')
      await votaTop5(A, id, c.slice(0, 5))
      await chiama(A, 'chiudi_voto', id, 'top5')
      await annota(A, c[1], 'chiuso')
      await concludi(id)
      await annota(A, c[2], 'conclusa')
      expect(await note(A)).toEqual(['aperto', 'chiuso', 'conclusa'])
    })
  })
})

describe('chi legge e chi scrive', () => {
  it('ognuno solo le sue: né un altro ospite, né la regia, né chi non è entrato', async () => {
    await db.prova(async () => {
      const { canzoni: [c1] } = await serata()
      await annota(A, c1, 'di Anna')
      await annota(B, c1, 'di Bruno, da casa')
      expect(await note(A)).toEqual(['di Anna'])
      expect(await note(B)).toEqual(['di Bruno, da casa'])
      expect(await note(REGIA)).toEqual([])
      expect(await note(ESTRANEO)).toEqual([])
      await expect(leggi(null, 'select testo from note_canzoni')).rejects.toThrow('permission denied')
    })
  })

  it('non si annota una canzone sconosciuta o di un’edizione a cui non si partecipa', async () => {
    await db.prova(async () => {
      const { canzoni: [c1] } = await serata()
      const altra = await chiama<string>(REGIA, 'crea_edizione', 2028, false)
      await chiama(REGIA, 'imposta_canzoni', altra, righe(1))
      const [sua] = await canzoni(REGIA, altra)
      for (const canzone of [sua, uid(99), null]) {
        await expect(annota(A, canzone, 'x')).rejects.toThrow('non_autorizzato')
        await expect(annota(A, canzone, '')).rejects.toThrow('non_autorizzato')
      }
      for (const chi of [REGIA, ESTRANEO]) await expect(annota(chi, c1, 'x')).rejects.toThrow('non_autorizzato')
      await expect(annota(null, c1, 'x')).rejects.toThrow('permission denied')
      expect(await tutte()).toEqual([])
    })
  })

  it('la tabella non si scrive direttamente, nemmeno la propria riga', async () => {
    await db.prova(async () => {
      const { id, persone, canzoni: [c1, c2] } = await serata()
      await annota(A, c1, 'mia')
      for (const [comando, valori] of [
        ['insert into note_canzoni values ($1, $2, $3, $4)', [id, persone.a, c2, 'x']],
        ["update note_canzoni set testo = 'x'", []],
        ['delete from note_canzoni', []],
        ['truncate note_canzoni', []],
      ] as const) {
        await expect(leggi(A, comando, [...valori])).rejects.toThrow('permission denied')
      }
      expect(await tutte()).toEqual(['mia'])
    })
  })
})

describe('che fine fa', () => {
  it('correggere o spostare la canzone la conserva; toglierla, se è solo annotata, riesce e la elimina', async () => {
    await db.prova(async () => {
      const { id, canzoni: c } = await serata()
      await annota(A, c[0], 'prima')
      await annota(A, c[1], 'seconda')
      const nuove = c.map((canzone, i) => ({ ...riga(i + 1), id: canzone }))
      Object.assign(nuove[0]!, { ordine: 2, titolo: 'Corretto' })
      Object.assign(nuove[1]!, { ordine: 1 })
      await chiama(REGIA, 'imposta_canzoni', id, nuove)
      expect(await note(A)).toEqual(['prima', 'seconda'])
      await chiama(REGIA, 'imposta_canzoni', id, nuove.slice(1))
      expect(await tutte()).toEqual(['seconda'])
    })
  })

  it('se ne va con l’ospite tolto dalla serata e con la persona eliminata, e le altre restano', async () => {
    await db.prova(async () => {
      const { id, persone, canzoni: [c1] } = await serata()
      await annota(A, c1, 'di Anna')
      await annota(B, c1, 'di Bruno')
      await chiama(REGIA, 'rimuovi_partecipante', id, persone.a)
      expect(await tutte()).toEqual(['di Bruno'])
      await chiama(REGIA, 'elimina_persona', persone.b)
      expect(await tutte()).toEqual([])
    })
  })

  it('se ne va con la prova', async () => {
    await db.prova(async () => {
      const { id, canzoni: [c1] } = await serata(true)
      await annota(A, c1, 'di prova')
      await chiama(REGIA, 'elimina_prova', id)
      expect(await tutte()).toEqual([])
    })
  })

  it('non entra nella copia della serata', async () => {
    await db.prova(async () => {
      const { id, canzoni: [c1] } = await serata()
      await annota(A, c1, 'segretissima')
      await concludi(id)
      const copia = JSON.stringify(await chiama(REGIA, 'copia_serata', id))
      expect(copia).toContain('"edizione"')
      expect(copia).not.toContain('segretissima')
      expect(copia).not.toContain('note')
    })
  })
})

describe('il video di una canzone', () => {
  const VIDEO = 'aB3_-x9ZkQ0'
  const video = async (chi: string, id: string) =>
    (await leggi<{ video: string | null }>(chi, 'select video from canzoni where edizione = $1 order by ordine', [id]))
      .map((r) => r.video)

  it('è facoltativo: assente, vuoto o null vale nessun video, e lo legge anche l’ospite', async () => {
    await db.prova(async () => {
      const { id } = await serata()
      expect(await video(A, id)).toEqual([null, null, null, null, null, null])
      const c = await canzoni(REGIA, id)
      const valori = [{ video: VIDEO }, {}, { video: '' }, { video: ' ' }, { video: null }, { video: ` ${VIDEO} ` }]
      await chiama(REGIA, 'imposta_canzoni', id, valori.map((v, i) => ({ ...riga(i + 1), id: c[i], ...v })))
      expect(await video(A, id)).toEqual([VIDEO, null, null, null, null, VIDEO])
      // Anche per una canzone nuova; e senza la chiave si toglie.
      await chiama(REGIA, 'imposta_canzoni', id, [
        ...c.map((canzone, i) => ({ ...riga(i + 1), id: canzone })), { ...riga(7), video: VIDEO },
      ])
      expect(await video(A, id)).toEqual([null, null, null, null, null, null, VIDEO])
    })
  })

  it('se non è un codice si rifiuta tutto l’elenco', async () => {
    await db.prova(async () => {
      const { id } = await serata()
      for (const sbagliato of [
        'aB3_-x9ZkQ', `${VIDEO}1`, 'aB3_-x9Zk 0', 'aB3_-x9ZkQ"', 'àB3_-x9ZkQ0', `https://youtu.be/${VIDEO}`,
      ]) {
        await expect(chiama(REGIA, 'imposta_canzoni', id, [{ ...riga(1), video: sbagliato }]), sbagliato)
          .rejects.toThrow('dati_non_validi')
      }
      expect(await canzoni(REGIA, id)).toHaveLength(6)
    })
  })

  it('correggere solo il video conserva voti e note', async () => {
    await db.prova(async () => {
      const { id, canzoni: c } = await serata()
      await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
      await votaTop5(A, id, c.slice(0, 5))
      await annota(A, c[0], 'resta')
      await chiama(REGIA, 'imposta_canzoni', id, c.map((canzone, i) => ({ ...riga(i + 1), id: canzone, video: VIDEO })))
      expect(await video(A, id)).toEqual(c.map(() => VIDEO))
      expect(await canzoni(REGIA, id)).toEqual(c)
      expect(await note(A)).toEqual(['resta'])
      expect((await leggi<{ canzone: string }>(A, 'select canzone from voti_top5 order by posto')).map((r) => r.canzone))
        .toEqual(c.slice(0, 5))
    })
  })
})
