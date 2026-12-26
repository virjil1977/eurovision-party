import type { Api } from '../api/tipi'
import { Pagina } from '../ui/Pagina'
import { Sala } from './Sala'
import { SoloRegia } from './SoloRegia'

/** La regia: prima l'accesso, poi le sue sezioni. */
export function Regia({ api, sezione }: { api: Api; sezione: string }) {
  return (
    <SoloRegia api={api}>
      {(accesso) => <Pagina><Sala api={api} sezione={sezione} {...accesso} /></Pagina>}
    </SoloRegia>
  )
}
