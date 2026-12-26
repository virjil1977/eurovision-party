import { expect, it } from 'vitest'
import { codiceVideo } from './youtube'

const CODICE = 'aB3_-x9ZkQ0'

it.each([
  `https://www.youtube.com/watch?v=${CODICE}`,
  `https://youtube.com/watch?v=${CODICE}`,
  `http://m.youtube.com/watch?app=desktop&v=${CODICE}&t=42s`,
  `https://www.youtube.com/watch?list=PLx&v=${CODICE}#dopo`,
  `https://youtu.be/${CODICE}?si=AbCdEf`,
  `https://www.youtube.com/embed/${CODICE}?rel=0`,
  `https://www.youtube.com/shorts/${CODICE}/`,
  `www.youtube.com/watch?v=${CODICE}`,
  `youtu.be/${CODICE}`,
  `  https://youtu.be/${CODICE} `,
])('%s: dà il codice', (link) => {
  expect(codiceVideo(link)).toBe(CODICE)
})

it.each([
  '', CODICE, 'non un indirizzo',
  `https://vimeo.com/${CODICE}`,
  `https://youtube.com.esempio.test/watch?v=${CODICE}`,
  `https://esempio.test/?u=https://youtu.be/${CODICE}`,
  `https://finto-youtube.com/watch?v=${CODICE}`,
  `https://youtu.be@esempio.test/${CODICE}`,
  `javascript:alert(1)//youtu.be/${CODICE}`,
  `ftp://youtu.be/${CODICE}`,
  'https://www.youtube.com/watch',
  'https://www.youtube.com/watch?v=corto',
  `https://www.youtube.com/watch?v=${CODICE}1`,
  `https://www.youtube.com/channel/${CODICE}`,
  `https://www.youtube.com/altro/embed/${CODICE}`,
  `https://youtu.be/altro/${CODICE}`,
  'https://www.youtube.com/results?search_query=canzone',
])('«%s»: null', (link) => {
  expect(codiceVideo(link)).toBeNull()
})
