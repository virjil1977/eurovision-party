import type { Api } from '../api/tipi'
import { Pagina } from '../ui/Pagina'
import { nuovaMemoria, type Memoria } from './contesto'
import { Sala } from './Sala'
import { SoloRegia } from './SoloRegia'

/** La regia: prima l'accesso, poi le sue sezioni. */
export function Regia({ api, sezione, memoria }: { api: Api; sezione: string; memoria: Memoria }) {
  return (
    <SoloRegia api={api}>
      {({ ricontrolla, esci }) => (
        <Pagina>
          <Sala
            {...{ api, sezione, memoria, ricontrolla }}
            esci={() => {
              Object.assign(memoria, nuovaMemoria())
              esci()
            }}
          />
        </Pagina>
      )}
    </SoloRegia>
  )
}
