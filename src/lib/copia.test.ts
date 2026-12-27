// @vitest-environment node
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import type { CopiaSerata } from '../api/tipi'
import { ErroreApi } from './errori'
import { creaCopia, nomeCopia, spazioInEsaurimento, type Avanzamento } from './copia'

type Persona = CopiaSerata['persone'][number]
const persona = (id: string, nome: string, altro: Partial<Persona> = {}): Persona => ({
  persona: id, nome, presente: true, punti_top5: null, posto_top5: null,
  punti_gioco2: null, nome_gioco2: null, totale: null, posto: null, ...altro,
})
const scatto = (autore: string, n: number) => ({
  id: `f${n}`, autore, percorso: `e/${autore}/${n}.jpg`, miniatura: `e/${autore}/${n}_m.jpg`, creata: `2027-05-15T20:0${n}:00+00:00`,
})
const voto = (chi: string, posto: number, paese: string, punti: number, artista = 'Åse Ünal', titolo = 'Così è') =>
  ({ persona: chi, posto, paese, artista, titolo, punti })

const dati = (altro: Partial<CopiaSerata> = {}): CopiaSerata => ({
  edizione: { id: 'e', anno: 2027, prova: false, top5_esclusa: false, piatti_esclusa: true },
  risultato: [{ posto: 1, paese: 'Svezia', artista: 'Åse Ünal', titolo: 'Così è' }],
  persone: [
    persona('ugo', 'Ugo Àncora'),
    persona('lia', 'Lia D’Època', { punti_top5: 0, posto_top5: 2 }),
    persona('zoe', 'Zoé 🎤', { presente: false, punti_top5: 12, posto_top5: 1 }),
  ],
  voti_top5: [voto('ugo', 1, 'Svezia', 12), voto('lia', 1, 'Malta', 0), voto('zoe', 1, 'Svezia', 12)],
  voti_piatti: [],
  foto: [],
  ...altro,
})
const byte = (percorso: string) => new TextEncoder().encode(`contenuto di ${percorso}`)
const scarica = async (percorso: string) => byte(percorso)
const apri = async (copia: Blob) => unzipSync(new Uint8Array(await copia.arrayBuffer()))
/** Le righe di un CSV, dopo aver controllato come comincia e come va a capo. */
const righe = (file: Uint8Array) => {
  expect([...file.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  const testo = strFromU8(file.slice(3))
  expect(testo.endsWith('\r\n')).toBe(true)
  return testo.slice(0, -2).split('\r\n')
}

describe('copia della serata', () => {
  it('classifica e voti si aprono in Excel, con gli accenti giusti', async () => {
    const file = await apri(await creaCopia(dati(), scarica))
    expect(Object.keys(file).sort()).toEqual(['classifica.csv', 'serata.json', 'voti.csv'])
    expect(righe(file['classifica.csv']!)).toEqual([
      'Posto Eurovision;Nickname;Presenza;Punti top 7',
      '1;Zoé 🎤;da casa;12',
      '2;Lia D’Època;alla festa;0',
      ';Ugo Àncora;alla festa;',
    ])
    // Il voto di Ugo non era completo: i suoi punti non contano, quindi non si scrivono.
    expect(righe(file['voti.csv']!)).toEqual([
      'Nickname;Gioco;Posto o piatto;Scelta;Artista;Titolo;Giusta;Punti',
      'Ugo Àncora;Top 7;1;Svezia;Åse Ünal;Così è;;',
      'Lia D’Època;Top 7;1;Malta;Åse Ünal;Così è;no;0',
      'Zoé 🎤;Top 7;1;Svezia;Åse Ünal;Così è;sì;12',
    ])
  })

  it("con il gioco dell'anno aggiunge i suoi punti, il podio della serata e le risposte", async () => {
    const gioco = { nome_gioco2: 'Ingrediente misterioso' }
    const file = await apri(await creaCopia(dati({
      edizione: { id: 'e', anno: 2028, prova: false, top5_esclusa: false, piatti_esclusa: false },
      persone: [
        persona('lia', 'Lia', { ...gioco, punti_top5: 0, posto_top5: 2, punti_gioco2: 20, totale: 20, posto: 1 }),
        persona('zoe', 'Zoë', { ...gioco, presente: false, punti_top5: 12, posto_top5: 1 }),
      ],
      voti_top5: [],
      voti_piatti: [
        { persona: 'lia', piatto: 'Tiramisù', risposta: 'Caffè', giusta: true },
        { persona: 'lia', piatto: 'Polpette', risposta: 'Menta', giusta: false },
      ],
    }), scarica))
    expect(righe(file['classifica.csv']!)).toEqual([
      'Posto Eurovision;Nickname;Presenza;Punti top 7;Punti Ingrediente misterioso;Totale della serata;Posto della serata',
      '1;Zoë;da casa;12;;;',
      '2;Lia;alla festa;0;20;20;1',
    ])
    expect(righe(file['voti.csv']!).slice(1)).toEqual([
      'Lia;Ingrediente misterioso;Tiramisù;Caffè;;;sì;', 'Lia;Ingrediente misterioso;Polpette;Menta;;;no;',
    ])
    const json = JSON.parse(strFromU8(file['serata.json']!))
    expect(json.voti_piatti).toHaveLength(2)
    expect(json.persone[0]).toMatchObject({ nome: 'Lia', punti_top5: 0, punti_gioco2: 20, totale: 20, posto: 1 })
  })

  it("se la top 7 è esclusa la classifica è quella del gioco dell'anno", async () => {
    const file = await apri(await creaCopia(dati({
      edizione: { id: 'e', anno: 2028, prova: false, top5_esclusa: true, piatti_esclusa: false },
      persone: [
        persona('a', 'Ada', { nome_gioco2: 'Quiz', punti_gioco2: 4, totale: 4, posto: 2 }),
        persona('b', 'Bea', { nome_gioco2: 'Quiz', punti_gioco2: 8, totale: 8, posto: 1 }),
      ],
      voti_top5: [],
    }), scarica))
    expect(righe(file['classifica.csv']!)).toEqual([
      'Nickname;Presenza;Punti Quiz;Totale della serata;Posto della serata',
      'Bea;alla festa;8;8;1',
      'Ada;alla festa;4;4;2',
    ])
  })

  it('una cella non può diventare una formula né rompere la riga', async () => {
    const strani = ['=1+1', '+39', '-Meno-', '@SOMMA(A1)', '  =2', '\tx', 'a;b', 'dice "ciao"', 'due\nrighe']
    const file = await apri(await creaCopia(dati({
      voti_top5: strani.map((titolo) => voto('zoe', 1, 'Svezia', 12, 'X', titolo)),
    }), scarica))
    const testo = strFromU8(file['voti.csv']!)
    for (const cella of ["'=1+1", "'+39", "'-Meno-", "'@SOMMA(A1)", "'  =2", "'\tx", '"a;b"', '"dice ""ciao"""', '"due\nrighe"']) {
      expect(testo).toContain(`;X;${cella};sì;12\r\n`)
    }
  })

  it('nemmeno il nickname, che è scritto da un ospite', async () => {
    const file = await apri(await creaCopia(dati({
      persone: [persona('zoe', '=1+1;"x"', { punti_top5: 12, posto_top5: 1 })],
      voti_top5: [voto('zoe', 1, 'Svezia', 12)],
    }), scarica))
    expect(righe(file['classifica.csv']!)[1]).toContain(`"'=1+1;""x""";alla festa;`)
    expect(righe(file['voti.csv']!)[1]).toContain(`"'=1+1;""x""";Top 7;`)
  })

  it('i nomi delle foto vanno bene su Windows e non si confondono', async () => {
    const autori: [string, string][] = [
      ['a', 'Zoë Perché'], ['b', 'Ugo/Pio Che?'], ['c', 'Ugo:Pio che*'], ['d', 'Con. Punto'], ['e', '.. ?'],
      ['g', 'Lungo'.repeat(40)], ['h', 'Zoe\u0308 Perche\u0301'],
    ]
    const file = await apri(await creaCopia(dati({
      persone: autori.map(([id, nome]) => persona(id, nome)),
      voti_top5: [],
      foto: [scatto('a', 1), scatto('b', 2), scatto('a', 3), scatto('c', 4), scatto('d', 5), scatto('e', 6), scatto('g', 7), scatto('h', 8)],
    }), scarica))
    const nomi = Object.keys(file).filter((n) => n.startsWith('foto/')).map((n) => n.slice(5))
    expect(nomi.filter((n) => !n.startsWith('Lungo'))).toEqual([
      'Zoë Perché_1.jpg', 'Ugo Pio Che_1.jpg', 'Zoë Perché_2.jpg', 'Ugo Pio che (2)_1.jpg', '_Con. Punto_1.jpg', 'Ospite_1.jpg',
      'Zoë Perché (2)_1.jpg',
    ])
    for (const n of nomi) {
      expect(n).not.toMatch(/[<>:"/\\|?*\u0000-\u001f]/)
      expect(n.length).toBeLessThanOrEqual(80)
    }
    expect(file['foto/Zoë Perché_2.jpg']).toEqual(byte('e/a/3.jpg'))
    const json = JSON.parse(strFromU8(file['serata.json']!))
    expect(json.foto[2]).toEqual({ ...scatto('a', 3), file: 'foto/Zoë Perché_2.jpg' })
    expect(json.persone[0].nome).toBe('Zoë Perché')
  })

  it('una foto che non si scarica finisce in mancanti.txt e la copia prosegue', async () => {
    const annota = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const passi: Avanzamento[] = []
    const foto = [scatto('zoe', 1), scatto('zoe', 2), scatto('lia', 3)]
    const file = await apri(await creaCopia(dati({ foto }), async (percorso) => {
      if (percorso.endsWith('/2.jpg')) throw new Error('404')
      return byte(percorso)
    }, { avanza: (passo) => passi.push(passo) }))
    expect(Object.keys(file).filter((n) => n.startsWith('foto/'))).toEqual(['foto/Zoé 🎤_1.jpg', 'foto/Lia D’Època_1.jpg'])
    const mancanti = strFromU8(file['mancanti.txt']!)
    expect(mancanti).toContain('foto/Zoé 🎤_2.jpg, caricata il 15/05/2027')
    expect(mancanti).not.toContain('_1.jpg')
    expect(JSON.parse(strFromU8(file['serata.json']!)).foto.map((f: { file: string | null }) => f.file)).toEqual([
      'foto/Zoé 🎤_1.jpg', null, 'foto/Lia D’Època_1.jpg',
    ])
    expect(passi).toEqual([
      { fatte: 0, totale: 3, mancanti: 0 }, { fatte: 1, totale: 3, mancanti: 0 },
      { fatte: 2, totale: 3, mancanti: 1 }, { fatte: 3, totale: 3, mancanti: 1 },
    ])
    // Il motivo resta a chi sviluppa, senza dire di chi è la foto.
    expect(annota.mock.calls).toEqual([['Foto 2 di 3 non scaricata: Error: 404']])
    annota.mockRestore()
  })

  it("se l'accesso non vale più si ferma subito", async () => {
    const chiesta = vi.fn(async () => {
      throw new ErroreApi('non_autorizzato')
    })
    const foto = [scatto('zoe', 1), scatto('zoe', 2)]
    await expect(creaCopia(dati({ foto }), chiesta)).rejects.toMatchObject({ codice: 'non_autorizzato' })
    expect(chiesta).toHaveBeenCalledTimes(1)
  })

  it('scarica una foto alla volta e, fermata, non ne chiede altre', async () => {
    const stop = new AbortController()
    let insieme = 0
    let massimo = 0
    const chiesta = vi.fn(async (percorso: string) => {
      massimo = Math.max(massimo, ++insieme)
      await new Promise((r) => setTimeout(r, 1))
      insieme--
      if (percorso.endsWith('/2.jpg')) stop.abort()
      return byte(percorso)
    })
    const foto = [1, 2, 3, 4].map((n) => scatto('zoe', n))
    await expect(creaCopia(dati({ foto }), chiesta, { segnale: stop.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(chiesta).toHaveBeenCalledTimes(2)
    expect(massimo).toBe(1)
  })
})

it('il nome del file dice l’anno e se è una prova', () => {
  const { edizione } = dati()
  expect(nomeCopia(edizione)).toBe('eurovision-party-2027.zip')
  expect(nomeCopia({ ...edizione, prova: true })).toBe('eurovision-party-2027-prova.zip')
})

it("avvisa dall'80% di 1 GB", () => {
  expect([0, 799_999_999, 800_000_000, 1_200_000_000].map(spazioInEsaurimento)).toEqual([false, false, true, true])
})
