import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: '/eurovision-party/',
  plugins: [react()],
  test: {
    projects: [
      { extends: true, test: { name: 'ui', environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] } },
      { extends: true, test: { name: 'sql', environment: 'node', include: ['tests/sql/**/*.test.ts'] } },
    ],
  },
})
