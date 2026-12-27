import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const valori = loadEnv(mode, process.cwd(), 'VITE_')
    const mancano = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_KEY'].filter((nome) => !valori[nome])
    if (mancano.length) throw new Error(`Manca ${mancano.join(' e ')}: senza, il sito pubblicato non funziona.`)
  }
  return {
    base: '/eurovision-party/',
    plugins: [react()],
    test: {
      projects: [
        { extends: true, test: { name: 'ui', environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] } },
        // Ogni prova può accendere un database suo, che a computer carico ci mette parecchio.
        { extends: true, test: { name: 'sql', environment: 'node', include: ['tests/sql/**/*.test.ts'], testTimeout: 20_000 } },
      ],
    },
  }
})
