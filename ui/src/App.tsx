import { PageHeader } from '@kirocrew/app-sdk/ui'
import { useState, useEffect } from 'react'
import { InstanceSwitcher } from './features/instance-switcher/InstanceSwitcher'
import { AgentsCard } from './features/agents/AgentsCard'
import { SessionsCard } from './features/browser-sessions/SessionsCard'
import { SavedSessionsCard } from './features/browser-sessions/SavedSessionsCard'
import { BrowserStream } from './features/browser-sessions/BrowserStream'
import { ActivityLog } from './features/activity-log/ActivityLog'

// React-internal routing: the app stays on the single registered /servicenow
// page. Sub-path navigation is intercepted by the dashboard as chat. Instead,
// the SessionsCard fires a custom DOM event to push a session ID into this
// component's state, which switches to the full-screen stream overlay.
export const SESSION_OPEN_EVENT = 'snd:open-session'

export default function ServiceNow() {
  const [reloadKey, setReloadKey] = useState(0)
  const [streamSession, setStreamSession] = useState<string | null>(null)
  const bump = () => setReloadKey((k) => k + 1)

  // Listen for the open-session event fired by SessionsCard ↗ button
  useEffect(() => {
    const handler = (e: Event) => {
      const sid = (e as CustomEvent<string>).detail
      if (sid) setStreamSession(sid)
    }
    window.addEventListener(SESSION_OPEN_EVENT, handler)
    return () => window.removeEventListener(SESSION_OPEN_EVENT, handler)
  }, [])

  // Full-screen stream overlay (React-internal "page")
  if (streamSession) {
    return (
      <div style={{
        position: 'fixed', inset: 0, background: '#000', zIndex: 1000,
        display: 'flex', flexDirection: 'column', alignItems: 'center',
      }}>
        {/* Header bar */}
        <div style={{
          width: '100%', display: 'flex', alignItems: 'center',
          justifyContent: 'space-between', padding: '8px 16px',
          background: 'rgba(0,0,0,0.8)', borderBottom: '1px solid #222',
        }}>
          <span style={{ color: '#888', fontSize: 11, fontFamily: 'monospace' }}>
            Browser Session · {streamSession.slice(0, 8)} · live
          </span>
          <button
            onClick={() => setStreamSession(null)}
            style={{
              background: 'transparent', border: '1px solid #444', color: '#aaa',
              borderRadius: 4, padding: '2px 10px', cursor: 'pointer', fontSize: 12,
            }}
          >
            ✕ Close
          </button>
        </div>
        {/* Stream canvas fills remaining height */}
        <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <BrowserStream sessionId={streamSession} />
        </div>
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title="ServiceNow"
        subtitle="Agent activity on your ServiceNow instances"
      />
      <div className="px-6 pb-8 overflow-y-auto flex-1 min-h-0 space-y-4">
        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
          <InstanceSwitcher onSwitch={bump} />
          <AgentsCard />
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <SessionsCard />
          <SavedSessionsCard />
        </div>
        <ActivityLog reloadKey={reloadKey} />
      </div>
    </>
  )
}
