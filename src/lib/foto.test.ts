import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { riduci, riduciPerGalleria } from './foto'

// jsdom non disegna: qui si controllano i calcoli. Orientamento ed EXIF si provano in un browser vero.
let larghezza = 0
let altezza = 0
let leggibile = true
const disegna = vi.fn()
const riempi = vi.fn()
const tele: { w: number; h: number; tipo?: string; qualita?: number }[] = []

beforeEach(() => {
  leggibile = true
  tele.length = 0
  vi.clearAllMocks()
  vi.stubGlobal('Image', class {
    onload?: () => void
    onerror?: () => void
    get naturalWidth() { return larghezza }
    get naturalHeight() { return altezza }
    set src(_: string) { queueMicrotask(() => (leggibile ? this.onload?.() : this.onerror?.())) }
  })
  URL.createObjectURL = vi.fn(() => 'blob:prova')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: disegna, fillRect: riempi } as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, fatto, tipo, qualita) {
    tele.push({ w: this.width, h: this.height, tipo, qualita })
    fatto(new Blob(['x'], { type: tipo }))
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const foto = (w: number, h: number) => {
  larghezza = w
  altezza = h
  return new File(['x'], 'foto.jpg')
}

it('riduce il lato lungo mantenendo le proporzioni, in JPEG 0,82', async () => {
  const ridotta = await riduci(foto(4000, 3000), 1600, false)
  expect(tele).toEqual([{ w: 1600, h: 1200, tipo: 'image/jpeg', qualita: 0.82 }])
  expect(ridotta.type).toBe('image/jpeg')
})

it('ritaglia il quadrato centrale', async () => {
  await riduci(foto(1000, 3000), 480, true)
  expect(tele[0]).toMatchObject({ w: 480, h: 480 })
  expect(disegna).toHaveBeenCalledWith(expect.anything(), 0, 1000, 1000, 1000, 0, 0, 480, 480)
})

it('non ingrandisce una foto piccola', async () => {
  await riduci(foto(300, 200), 1600, false)
  expect(tele[0]).toMatchObject({ w: 300, h: 200 })
})

it('di una foto illeggibile dà un errore chiaro e libera la memoria', async () => {
  leggibile = false
  await expect(riduci(foto(1, 1), 480, true)).rejects.toMatchObject({ codice: 'foto_illeggibile' })
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:prova')
})

it('se il telefono non riesce a produrre il JPEG dà lo stesso errore', async () => {
  vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((fatto) => fatto(null))
  await expect(riduci(foto(10, 10), 480, true)).rejects.toMatchObject({ codice: 'foto_illeggibile' })
})

it('per la galleria prepara la foto da 1600 e la miniatura da 400, aprendola una volta sola', async () => {
  const { immagine, miniatura } = await riduciPerGalleria(foto(3000, 4000))
  expect(tele).toEqual([
    { w: 1200, h: 1600, tipo: 'image/jpeg', qualita: 0.82 }, { w: 300, h: 400, tipo: 'image/jpeg', qualita: 0.82 },
  ])
  expect([immagine.type, miniatura.type]).toEqual(['image/jpeg', 'image/jpeg'])
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
})
