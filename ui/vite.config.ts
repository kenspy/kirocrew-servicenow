import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const ENTRIES: Record<string, string> = {
  index: 'src/App.tsx',
  session: 'src/session.tsx',
}

// Build ONE self-contained entry per invocation (selected by VITE_ENTRY,
// default 'index'). Building entries separately keeps each .mjs fully inlined
// — no shared/code-split chunk — matching how the host serves dist/*.mjs.
const ENTRY = process.env.VITE_ENTRY || 'index'

export default defineConfig({
  plugins: [react()],
  build: {
    // Only the first pass clears dist; later passes append.
    emptyOutDir: ENTRY === 'index',
    lib: {
      entry: ENTRIES[ENTRY],
      formats: ['es'],
      fileName: () => `${ENTRY}.mjs`,
    },
    outDir: 'dist',
    rollupOptions: {
      external: [
        'react', 'react-dom', 'react/jsx-runtime',
        '@kirocrew/app-sdk', '@kirocrew/app-sdk/ui', 'lucide-react',
      ],
    },
  },
})
