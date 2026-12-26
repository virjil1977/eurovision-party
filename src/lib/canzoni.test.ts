import { describe, expect, it } from 'vitest'
import { abbina, cambi, leggiCanzoni, scriviCanzoni } from './canzoni'

const canzone = (id: string, ordine: number, paese: string, artista = `Artista ${id}`, titolo = `Titolo ${id}`) =>
  ({ id, ordine, paese, artista, titolo, video: null as string | null })

describe('leggiCanzoni', () => {
  it('salta le righe vuote e toglie gli spazi', () => {
    expect(leggiCanzoni('Italia; Tizio ; Canzone\n\n Malta;Aidan;Bella')).toEqual({
      righe: [
        { ordine: 1, paese: 'Italia', artista: 'Tizio', titolo: 'Canzone', video: null },
        { ordine: 2, paese: 'Malta', artista: 'Aidan', titolo: 'Bella', video: null },
      ],
      errori: [],
    })
  })

  it.each([
    ['Italia; Tizio', 'manca il titolo'],
    ['Italia;;Canzone', "manca l'artista"],
    ['; Tizio; Canzone', 'manca il paese'],
    ['Italia', "mancano l'artista e il titolo"],
    ['Italia; Tizio; Canzone; altro', 'il link non è quello di un video di YouTube'],
    ['Italia; Tizio; Canzone; https://vimeo.com/123', 'il link non è quello di un video di YouTube'],
    ['Italia; Tizio; Canzone; https://youtu.be/aB3_-x9ZkQ0; altro', 'ci sono troppi punti e virgola'],
  ])('%s: %s', (testo, motivo) => {
    expect(leggiCanzoni(testo)).toEqual({ righe: [], errori: [{ riga: 1, motivo }] })
  })

  it('conta le righe come si vedono nel testo, vuote comprese, e tiene quelle buone', () => {
    const { righe, errori } = leggiCanzoni('Italia;A;B\r\n\r\nMalta;C\r\nCipro;D;E')
    expect(errori).toEqual([{ riga: 3, motivo: 'manca il titolo' }])
    expect(righe.map((r) => r.paese)).toEqual(['Italia', 'Cipro'])
  })

  it('un paese ha una sola canzone', () => {
    expect(leggiCanzoni('Italia;A;B\n italia ;C;D').errori).toEqual([{ riga: 2, motivo: 'questo paese è già alla riga 1' }])
  })

  it('perdona un punto e virgola in fondo, e un testo vuoto non dà nulla', () => {
    expect(leggiCanzoni('Italia;A;B;').errori).toEqual([])
    expect(leggiCanzoni(' \n ')).toEqual({ righe: [], errori: [] })
  })

  it('il link YouTube è facoltativo: ne resta il codice', () => {
    const { righe, errori } = leggiCanzoni('Italia;A;B; https://www.youtube.com/watch?v=aB3_-x9ZkQ0&t=3 ;\nMalta;C;D')
    expect(errori).toEqual([])
    expect(righe.map((r) => r.video)).toEqual(['aB3_-x9ZkQ0', null])
    expect(scriviCanzoni(righe)).toBe('Italia; A; B; https://youtu.be/aB3_-x9ZkQ0\nMalta; C; D')
    expect(leggiCanzoni(scriviCanzoni(righe)).righe).toEqual(righe)
  })

  it('rilegge ciò che scrive', () => {
    const { righe } = leggiCanzoni(scriviCanzoni([canzone('a', 1, 'Italia'), canzone('b', 2, 'Malta')]))
    expect(righe.map((r) => r.paese)).toEqual(['Italia', 'Malta'])
  })
})

describe('abbina: una canzone che c’era resta la stessa', () => {
  const attuali = [canzone('a', 1, 'Italia'), canzone('b', 2, 'Malta'), canzone('c', 3, 'Cipro')]
  const id = (testo: string) => abbina(leggiCanzoni(testo).righe, attuali).map((r) => r.id)

  it('anche se cambia posto, artista o titolo', () => {
    expect(id('CIPRO;Artista c;Titolo c\nItalia;Altro;Titolo nuovo\nMalta;Artista b;Titolo b')).toEqual(['c', 'a', 'b'])
  })
  it('anche se si corregge il nome del paese', () => {
    expect(id('Italia;Artista a;Titolo a\nMoldavia;Artista b;Titolo b')).toEqual(['a', 'b'])
  })
  it('un paese nuovo è una canzone nuova, senza id', () => {
    const [riga] = abbina(leggiCanzoni('Grecia;X;Y').righe, attuali)
    expect(riga).toEqual({ ordine: 1, paese: 'Grecia', artista: 'X', titolo: 'Y', video: null })
  })
  it('nessun id finisce su due righe', () => {
    expect(id('Italia;Artista b;Titolo b\nGrecia;Artista a;Titolo a')).toEqual(['a', undefined])
  })
})

it('cambi dice che cosa è nuovo, corretto, spostato e tolto', () => {
  const attuali = [canzone('a', 1, 'Italia'), canzone('b', 2, 'Malta'), canzone('c', 3, 'Cipro')]
  const di = (testo: string) => cambi(abbina(leggiCanzoni(testo).righe, attuali), attuali)
  expect(di(scriviCanzoni(attuali))).toEqual({ nuove: [], corrette: [], tolte: [], spostate: false })
  const { nuove, corrette, tolte, spostate } = di('Cipro;Artista c;Titolo c\nItalia;Artista a;Altro\nGrecia;X;Y')
  expect([nuove.map((r) => r.paese), corrette.map((r) => r.id), tolte.map((c) => c.id), spostate])
    .toEqual([['Grecia'], ['a'], ['b'], true])
  // Il solo link è una correzione della stessa canzone.
  const conVideo = di(scriviCanzoni(attuali.map((c) => (c.id === 'b' ? { ...c, video: 'aB3_-x9ZkQ0' } : c))))
  expect(conVideo).toMatchObject({ nuove: [], corrette: [{ id: 'b', video: 'aB3_-x9ZkQ0' }], tolte: [], spostate: false })
  // Togliere una canzone fa scalare le altre: non è uno spostamento.
  expect(di('Malta;Artista b;Titolo b\nCipro;Artista c;Titolo c').spostate).toBe(false)
})
