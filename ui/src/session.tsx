/**
 * Standalone entry point for the /servicenow-session page.
 * Bundled separately as dist/session.mjs so this page can have its own
 * mount function without the full app shell.
 */
import { createRoot } from 'react-dom/client'
import { BrowserStream } from './features/browser-sessions/BrowserStream'

function SessionPage() {
  const sessionId = new URLSearchParams(window.location.search).get('id')

  if (!sessionId) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', gap: 12,
        background: '#0d0f12', color: '#e2e8f0',
      }}>
        <div style={{ fontSize: 48 }}>🖥️</div>
        <div style={{ fontSize: 18, fontWeight: 600 }}>Session Stream</div>
        <div style={{ fontSize: 13, color: '#888', fontFamily: 'monospace' }}>
          No session ID. Open a session from the ServiceNow app.
        </div>
        <div style={{ fontSize: 11, color: '#555', fontFamily: 'monospace', marginTop: 8 }}>
          path: {window.location.pathname} | search: {window.location.search || '(none)'}
        </div>
      </div>
    )
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, background: '#000',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
    }}>
      <div style={{
        width: '100%', display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', padding: '8px 16px',
        background: 'rgba(0,0,0,0.8)', borderBottom: '1px solid #222',
      }}>
        <span style={{ color: '#888', fontSize: 11, fontFamily: 'monospace' }}>
          Browser Session · {sessionId.slice(0, 8)} · live
        </span>
      </div>
      <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <BrowserStream sessionId={sessionId} />
      </div>
    </div>
  )
}

export function mount(container: HTMLElement) {
  createRoot(container).render(<SessionPage />)
}
